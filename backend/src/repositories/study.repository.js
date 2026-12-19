import { randomUUID } from "node:crypto";

import { packVector, unpackVector } from "../integrations/embeddings.js";

/**
 * Safely decode MySQL JSON column values (which mysql2 may return as string or parsed JS value).
 * @template T
 * @param {unknown} value
 * @param {T} fallback
 * @returns {T}
 */
function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return /** @type {T} */ (value);
}

/** @param {Date | string} value */
function toIsoDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/** @param {Date | string} value */
function toIsoTimestamp(value) {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

/** @param {any} row @param {Map<string, string>} [endorsements] */
function mapSourceRow(row, endorsements) {
  const src = {
    index: 0,
    id: row.id,
    title: row.title,
    shortLabel: row.short_label,
    unitId: row.unit_id,
    type: row.source_type,
    citation: row.citation,
    court: row.court ?? undefined,
    jurisdiction: row.jurisdiction ?? "KE",
    authorityWeight: row.authority_weight ?? "binding_kenya",
    year: Number(row.doc_year),
    paragraphRef: row.paragraph_ref,
    excerpt: row.excerpt,
    sourceUrl: row.source_url,
    verified: Boolean(row.verified),
    reviewStatus: row.review_status ?? "verified",
    treatmentStatus: row.treatment_status,
    lastCheckedAt: toIsoDate(row.last_checked_at),
  };
  if (row.treatment_note) src.treatmentNote = row.treatment_note;
  if (row.principle) src.principle = row.principle;
  if (row.ratio) src.ratio = row.ratio;
  if (row.section_ref) src.section = row.section_ref;
  const rev = endorsements?.get(row.id);
  if (rev) src.reviewedBy = rev;
  return src;
}

/** @param {any} row @param {{ citedAuthorities: string[], citedBy: string[], reviewedBy?: string }} extra */
function mapBriefRow(row, extra) {
  const brief = {
    id: row.id,
    caseName: row.case_name,
    citation: row.citation,
    court: row.court,
    jurisdiction: row.jurisdiction ?? "KE",
    authorityWeight: row.authority_weight ?? "binding_kenya",
    year: Number(row.doc_year),
    unitId: row.unit_id,
    facts: row.facts,
    proceduralHistory: row.procedural_history,
    issues: parseJson(row.issues_json, []),
    holding: row.holding,
    ratioDecidendi: row.ratio_decidendi,
    statutesAndCasesCited: parseJson(row.statutes_cited_json, []),
    sourceUrl: row.source_url,
    treatmentStatus: row.treatment_status,
    citedAuthorities: extra.citedAuthorities,
    citedBy: extra.citedBy,
    lastCheckedAt: toIsoDate(row.last_checked_at),
  };
  if (row.treatment_note) brief.treatmentNote = row.treatment_note;
  if (extra.reviewedBy) brief.reviewedBy = extra.reviewedBy;
  return brief;
}

/** @param {any} row */
function mapGraphNode(row) {
  const node = {
    id: row.id,
    label: row.label,
    citation: row.citation,
    summary: row.summary,
  };
  if (row.court) node.court = row.court;
  if (row.doc_year !== null && row.doc_year !== undefined) node.year = Number(row.doc_year);
  if (row.treatment_status) node.treatmentStatus = row.treatment_status;
  if (row.brief_id) node.briefId = row.brief_id;
  return node;
}

/** @param {any} row */
function mapFlashcardRow(row) {
  const back = {
    ratio: row.back_ratio,
    citation: row.back_citation,
  };
  if (row.back_section) back.section = row.back_section;
  const card = {
    id: row.id,
    unitId: row.unit_id,
    front: row.front,
    back,
    dueAt: toIsoTimestamp(row.due_at),
    intervalDays: Number(row.interval_days ?? 0),
    easeFactor: Number(row.ease_factor ?? 2.5),
    repetitions: Number(row.repetitions ?? 0),
    lapses: Number(row.lapses ?? 0),
  };
  if (row.last_reviewed_at) card.lastReviewedAt = toIsoTimestamp(row.last_reviewed_at);
  if (row.first_reviewed_at) card.firstReviewedAt = toIsoTimestamp(row.first_reviewed_at);
  if (row.content_hash) card.contentHash = row.content_hash;
  if (row.source_id) card.sourceId = row.source_id;
  if (row.is_custom) card.custom = true;
  if (row.pinned) card.pinned = true;
  card.createdAt = toIsoTimestamp(row.created_at);
  return card;
}

/**
 * MySQL 8.4 repository for Phase 5B Student Study Modules:
 * curriculum/reference tables, per-user notes/bookmarks/offline/flashcards/quizzes/progress,
 * and collaborative study groups.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createStudyRepository(pool) {
  /** @returns {Promise<Map<string, string>>} */
  async function loadEndorsements() {
    const [rows] = await pool.execute(`SELECT brief_id, reviewer_label FROM brief_endorsements`);
    return new Map(rows.map((r) => [r.brief_id, r.reviewer_label]));
  }

  /**
   * Hydrate a StudyGroup row into the frontend `StudyGroup` DTO, translating
   * `viewerUserId` to `"me"` in member IDs, readings, decks, and moots so the
   * frontend cohort workspace works identically for live multi-user sessions.
   *
   * @param {any} groupRow
   * @param {string} viewerUserId
   */
  async function hydrateGroup(groupRow, viewerUserId) {
    const gid = groupRow.id;
    const refId = (uid) => (uid === viewerUserId ? "me" : uid);

    const [
      [memberRows],
      [readingRows],
      [readingDoneRows],
      [noteRows],
      [msgRows],
      [cardRows],
      [cardReviewRows],
      [mootRows],
      [mootTurnRows],
    ] = await Promise.all([
      pool.execute(
        `SELECT m.user_id, m.member_role, u.full_name
         FROM study_group_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ?
         ORDER BY m.joined_at ASC`,
        [gid],
      ),
      pool.execute(
        `SELECT id, title FROM study_group_readings WHERE group_id = ? ORDER BY created_at ASC`,
        [gid],
      ),
      pool.execute(
        `SELECT d.reading_id, d.user_id
         FROM study_group_reading_done d
         JOIN study_group_readings r ON r.id = d.reading_id
         WHERE r.group_id = ?`,
        [gid],
      ),
      pool.execute(
        `SELECT id, author_id, author_name, brief_id, body
         FROM study_group_notes WHERE group_id = ? ORDER BY created_at DESC`,
        [gid],
      ),
      pool.execute(
        `SELECT id, author_id, author_name, body, source_id, created_at
         FROM study_group_messages WHERE group_id = ? ORDER BY created_at ASC`,
        [gid],
      ),
      pool.execute(
        `SELECT id, author_id, front, back
         FROM study_group_cards WHERE group_id = ? ORDER BY created_at DESC`,
        [gid],
      ),
      pool.execute(
        `SELECT cr.card_id, cr.user_id, cr.is_correct
         FROM study_group_card_reviews cr
         JOIN study_group_cards c ON c.id = cr.card_id
         WHERE c.group_id = ?`,
        [gid],
      ),
      pool.execute(`SELECT * FROM study_group_moots WHERE group_id = ? ORDER BY created_at DESC`, [
        gid,
      ]),
      pool.execute(
        `SELECT t.*
         FROM study_group_moot_turns t
         JOIN study_group_moots m ON m.id = t.moot_id
         WHERE m.group_id = ?
         ORDER BY t.turn_number ASC`,
        [gid],
      ),
    ]);

    const doneByReading = new Map();
    for (const d of readingDoneRows) {
      const list = doneByReading.get(d.reading_id) ?? [];
      list.push(refId(d.user_id));
      doneByReading.set(d.reading_id, list);
    }

    const reviewsByCard = new Map();
    for (const rv of cardReviewRows) {
      const entry = reviewsByCard.get(rv.card_id) ?? { gotBy: [], missedBy: [] };
      const mid = refId(rv.user_id);
      if (rv.is_correct) entry.gotBy.push(mid);
      else entry.missedBy.push(mid);
      reviewsByCard.set(rv.card_id, entry);
    }

    const turnsByMoot = new Map();
    for (const t of mootTurnRows) {
      const list = turnsByMoot.get(t.moot_id) ?? [];
      list.push({
        n: Number(t.turn_number),
        side: t.side,
        authorId: t.author_id ? refId(t.author_id) : "me",
        text: t.body,
        benchQuestion: t.bench_question,
        ...(t.is_demo_draft ? { demoDraft: true } : {}),
      });
      turnsByMoot.set(t.moot_id, list);
    }

    const sharedBriefIds = [...new Set(noteRows.map((n) => n.brief_id).filter(Boolean))];

    return {
      id: groupRow.id,
      name: groupRow.name,
      unitId: groupRow.unit_id,
      inviteCode: groupRow.invite_code,
      members: memberRows.map((m) => ({
        id: refId(m.user_id),
        name: m.full_name,
        role: m.member_role === "owner" ? "owner" : "member",
      })),
      reading: readingRows.map((r) => ({
        id: r.id,
        title: r.title,
        doneBy: doneByReading.get(r.id) ?? [],
      })),
      sharedBriefIds,
      notes: noteRows.map((n) => ({
        id: n.id,
        author: n.author_name,
        text: n.body,
        ...(n.brief_id ? { briefId: n.brief_id } : {}),
      })),
      messages: msgRows.map((m) => ({
        id: m.id,
        author: m.author_name,
        text: m.body,
        createdAt: toIsoTimestamp(m.created_at),
        ...(m.source_id ? { sourceId: m.source_id } : {}),
      })),
      deck: cardRows.map((c) => {
        const stats = reviewsByCard.get(c.id) ?? { gotBy: [], missedBy: [] };
        return {
          id: c.id,
          authorId: c.author_id ? refId(c.author_id) : "me",
          front: c.front,
          back: c.back,
          gotBy: stats.gotBy,
          missedBy: stats.missedBy,
        };
      }),
      moots: mootRows.map((m) => {
        const seats = {};
        if (m.seat_appellant) seats.appellant = refId(m.seat_appellant);
        if (m.seat_respondent) seats.respondent = refId(m.seat_respondent);
        if (m.seat_bench) seats.bench = refId(m.seat_bench);
        const dto = {
          id: m.id,
          problemId: m.problem_id,
          title: m.title,
          issue: m.issue,
          seats,
          turns: turnsByMoot.get(m.id) ?? [],
          totalTurns: Number(m.total_turns),
          status: m.status,
          ...(m.created_at ? { createdAt: toIsoTimestamp(m.created_at) } : {}),
        };
        if (m.verdict_winner) {
          dto.verdict = {
            appellantScore: Number(m.verdict_appellant_score),
            respondentScore: Number(m.verdict_respondent_score),
            comment: m.verdict_comment ?? "",
            winner: m.verdict_winner,
            ...(m.verdict_demo_draft ? { demoDraft: true } : {}),
          };
        }
        return dto;
      }),
    };
  }

  return {
    async listUnits() {
      const [rows] = await pool.execute(
        `SELECT * FROM study_units ORDER BY sort_order ASC, name ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        code: r.code,
        level: r.level,
        description: r.description,
        documentCount: Number(r.document_count ?? 0),
        topics: parseJson(r.topics_json, []),
      }));
    },

    /** @param {string} unitId */
    async findUnitById(unitId) {
      const [rows] = await pool.execute(`SELECT * FROM study_units WHERE id = ? LIMIT 1`, [unitId]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id,
        slug: r.slug,
        name: r.name,
        code: r.code,
        level: r.level,
        description: r.description,
        documentCount: Number(r.document_count ?? 0),
        topics: parseJson(r.topics_json, []),
      };
    },

    async listSources({ unitId } = {}) {
      const endorsements = await loadEndorsements();
      const [rows] = unitId
        ? await pool.execute(`SELECT * FROM legal_sources WHERE unit_id = ?`, [unitId])
        : await pool.execute(`SELECT * FROM legal_sources`);
      return rows.map((r) => mapSourceRow(r, endorsements));
    },

    /** @param {string[]} ids */
    async listSourcesByIds(ids) {
      if (!ids.length) return [];
      const endorsements = await loadEndorsements();
      const placeholders = ids.map(() => "?").join(", ");
      const [rows] = await pool.execute(
        `SELECT * FROM legal_sources WHERE id IN (${placeholders})`,
        ids,
      );
      return rows.map((r) => mapSourceRow(r, endorsements));
    },

    async listBriefs({ unitId } = {}) {
      const [briefRows, edgeRows, endorsements] = await Promise.all([
        unitId
          ? pool.execute(`SELECT * FROM case_briefs WHERE unit_id = ?`, [unitId]).then(([r]) => r)
          : pool.execute(`SELECT * FROM case_briefs`).then(([r]) => r),
        pool.execute(`SELECT from_node_id, to_node_id FROM citation_graph_edges`).then(([r]) => r),
        loadEndorsements(),
      ]);

      return briefRows.map((b) =>
        mapBriefRow(b, {
          citedAuthorities: edgeRows
            .filter((e) => e.from_node_id === b.id)
            .map((e) => e.to_node_id),
          citedBy: edgeRows.filter((e) => e.to_node_id === b.id).map((e) => e.from_node_id),
          reviewedBy: endorsements.get(b.id),
        }),
      );
    },

    /** @param {string} id */
    async findBriefById(id) {
      const [rows] = await pool.execute(`SELECT * FROM case_briefs WHERE id = ? LIMIT 1`, [id]);
      const b = rows[0];
      if (!b) return null;
      const [[edges], endorsements] = await Promise.all([
        pool.execute(
          `SELECT from_node_id, to_node_id FROM citation_graph_edges WHERE from_node_id = ? OR to_node_id = ?`,
          [id, id],
        ),
        loadEndorsements(),
      ]);
      return mapBriefRow(b, {
        citedAuthorities: edges.filter((e) => e.from_node_id === id).map((e) => e.to_node_id),
        citedBy: edges.filter((e) => e.to_node_id === id).map((e) => e.from_node_id),
        reviewedBy: endorsements.get(id),
      });
    },

    /** @param {string[]} ids */
    async findBriefsByIds(ids) {
      const unique = [...new Set((ids ?? []).filter(Boolean))];
      if (!unique.length) return [];
      const placeholders = unique.map(() => "?").join(", ");
      const [[briefRows], [edgeRows], endorsements] = await Promise.all([
        pool.execute(`SELECT * FROM case_briefs WHERE id IN (${placeholders})`, unique),
        pool.execute(
          `SELECT from_node_id, to_node_id FROM citation_graph_edges
           WHERE from_node_id IN (${placeholders}) OR to_node_id IN (${placeholders})`,
          [...unique, ...unique],
        ),
        loadEndorsements(),
      ]);
      return briefRows.map((b) =>
        mapBriefRow(b, {
          citedAuthorities: edgeRows
            .filter((e) => e.from_node_id === b.id)
            .map((e) => e.to_node_id),
          citedBy: edgeRows.filter((e) => e.to_node_id === b.id).map((e) => e.from_node_id),
          reviewedBy: endorsements.get(b.id),
        }),
      );
    },

    /**
     * Sync an approved/indexed corpus_documents entry into legal_sources so Tutor RAG can retrieve it.
     * @param {{
     *   id: string, title: string, type: string, unitId: string, citation: string,
     *   courtOrBody?: string, year?: number, licenceNote?: string, sourceUrl?: string,
     *   treatment?: string | null, lastCheckedAt?: string, jurisdiction?: string, authorityWeight?: string
     * }} doc
     */
    async upsertLegalSourceFromDocument(doc) {
      const url = String(doc.sourceUrl ?? "").toLowerCase();
      let jurisdiction = doc.jurisdiction ?? "KE";
      let authorityWeight = doc.authorityWeight ?? "binding_kenya";
      if (!doc.jurisdiction) {
        if (doc.type === "theory") {
          jurisdiction = "COMPARATIVE";
          authorityWeight = "doctrinal_theory";
        } else if (url.includes("bailii.org") || url.includes("legislation.gov.uk")) {
          jurisdiction = "UK";
          authorityWeight = "received_common_law";
        } else if (url.includes("austlii.edu.au")) {
          jurisdiction = "AU";
          authorityWeight = "persuasive_comparative";
        }
      }
      const shortLabel = `${doc.title.slice(0, 60)}${doc.year ? `, ${doc.year}` : ""}`.slice(0, 80);
      const excerpt =
        `${doc.title} (${doc.citation}) — ${doc.courtOrBody ?? "Kenya"}${doc.licenceNote ? `. ${doc.licenceNote}` : ""}`.slice(
          0,
          2000,
        );
      const sourceUrl =
        doc.sourceUrl || `https://new.kenyalaw.org/search/?q=${encodeURIComponent(doc.title)}`;
      const treatmentStatus = doc.treatment ?? "good_law";
      const lastCheckedAt = doc.lastCheckedAt ?? new Date().toISOString().slice(0, 10);

      const hasTreatmentNote = doc.treatmentNote !== undefined;
      await pool.execute(
        `INSERT INTO legal_sources
          (id, title, short_label, unit_id, source_type, citation, court, jurisdiction, authority_weight, doc_year, paragraph_ref, excerpt, source_url, treatment_status, treatment_note, verified, review_status, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'verified', ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title), short_label = VALUES(short_label), unit_id = VALUES(unit_id),
           source_type = VALUES(source_type), citation = VALUES(citation), court = VALUES(court),
           jurisdiction = VALUES(jurisdiction), authority_weight = VALUES(authority_weight),
           doc_year = VALUES(doc_year), excerpt = VALUES(excerpt), source_url = VALUES(source_url),
           treatment_status = VALUES(treatment_status),
           treatment_note = IF(?, VALUES(treatment_note), treatment_note),
           verified = 1, review_status = 'verified',
           last_checked_at = VALUES(last_checked_at)`,
        [
          doc.id,
          doc.title,
          shortLabel,
          doc.unitId,
          doc.type,
          doc.citation,
          doc.courtOrBody ?? null,
          jurisdiction,
          authorityWeight,
          Number(doc.year ?? new Date().getFullYear()),
          doc.courtOrBody ?? "Admin corpus",
          excerpt,
          sourceUrl,
          treatmentStatus,
          doc.treatmentNote ?? null,
          lastCheckedAt,
          hasTreatmentNote ? 1 : 0,
        ],
      );
      return this.listSourcesByIds([doc.id]).then((rows) => rows[0] ?? null);
    },

    /** @param {string} docId */
    async deleteLegalSourceFromDocument(docId) {
      await pool.execute(`DELETE FROM legal_sources WHERE id = ?`, [docId]);
    },

    /** @param {string} nodeId */
    async getCitationGraph(nodeId) {
      const [[allNodeRows], [edgeRows]] = await Promise.all([
        pool.execute(`SELECT * FROM citation_graph_nodes ORDER BY label ASC`),
        pool.execute(
          `SELECT from_node_id, to_node_id, relation
           FROM citation_graph_edges
           WHERE from_node_id = ? OR to_node_id = ?`,
          [nodeId, nodeId],
        ),
      ]);
      const nodeMap = new Map(allNodeRows.map((n) => [n.id, mapGraphNode(n)]));
      const center = nodeMap.get(nodeId);
      if (!center) return null;
      const authorities = edgeRows
        .filter((e) => e.from_node_id === nodeId)
        .map((e) => ({ node: nodeMap.get(e.to_node_id), relation: e.relation }))
        .filter((l) => Boolean(l.node));
      const citedBy = edgeRows
        .filter((e) => e.to_node_id === nodeId)
        .map((e) => ({ node: nodeMap.get(e.from_node_id), relation: e.relation }))
        .filter((l) => Boolean(l.node));
      return {
        center,
        authorities,
        citedBy,
        allNodes: allNodeRows.map((n) => ({ id: n.id, label: n.label })),
      };
    },

    /** @param {string} id */
    async resolveTargetLabel(id) {
      const [[srcRows], [nodeRows]] = await Promise.all([
        pool.execute(`SELECT title FROM legal_sources WHERE id = ? LIMIT 1`, [id]),
        pool.execute(`SELECT label FROM citation_graph_nodes WHERE id = ? LIMIT 1`, [id]),
      ]);
      return srcRows[0]?.title ?? nodeRows[0]?.label ?? id;
    },

    /** @param {string} userId @param {string} briefId */
    async markBriefStudied(userId, briefId) {
      await pool.execute(
        `INSERT IGNORE INTO study_studied_briefs (user_id, brief_id) VALUES (?, ?)`,
        [userId, briefId],
      );
      await this.touchActivity(userId);
    },

    /** @param {string} userId */
    async getSavedLibrary(userId) {
      const [[bookmarkRows], [noteRows], [offlineRows], [packRows]] = await Promise.all([
        pool.execute(
          `SELECT source_id FROM study_bookmarks WHERE user_id = ? ORDER BY created_at DESC`,
          [userId],
        ),
        pool.execute(
          `SELECT id, target_id, target_label, body, created_at
           FROM study_notes WHERE user_id = ? ORDER BY created_at DESC`,
          [userId],
        ),
        pool.execute(
          `SELECT source_id FROM study_offline_sources WHERE user_id = ? ORDER BY created_at DESC`,
          [userId],
        ),
        pool.execute(
          `SELECT unit_id, unit_name, brief_count, size_kb, saved_at
           FROM study_offline_packs WHERE user_id = ? ORDER BY saved_at DESC`,
          [userId],
        ),
      ]);

      const bookmarkIds = bookmarkRows.map((r) => r.source_id);
      const offlineIds = offlineRows.map((r) => r.source_id);
      const sources = await this.listSourcesByIds([...new Set([...bookmarkIds, ...offlineIds])]);
      const srcById = new Map(sources.map((s) => [s.id, s]));

      return {
        notes: noteRows.map((n) => ({
          id: n.id,
          targetId: n.target_id,
          targetLabel: n.target_label,
          body: n.body,
          createdAt: toIsoTimestamp(n.created_at),
        })),
        bookmarks: bookmarkIds.map((id) => srcById.get(id)).filter(Boolean),
        offlineSources: offlineIds,
        offlineItems: offlineIds.map((id) => srcById.get(id)).filter(Boolean),
        packs: packRows.map((p) => ({
          unitId: p.unit_id,
          name: p.unit_name,
          briefCount: Number(p.brief_count),
          sizeKb: Number(p.size_kb),
          savedAt: toIsoTimestamp(p.saved_at),
        })),
      };
    },

    /** @param {string} userId @param {string} sourceId */
    async toggleBookmark(userId, sourceId) {
      const [existing] = await pool.execute(
        `SELECT 1 FROM study_bookmarks WHERE user_id = ? AND source_id = ? LIMIT 1`,
        [userId, sourceId],
      );
      if (existing.length) {
        await pool.execute(`DELETE FROM study_bookmarks WHERE user_id = ? AND source_id = ?`, [
          userId,
          sourceId,
        ]);
      } else {
        await pool.execute(`INSERT INTO study_bookmarks (user_id, source_id) VALUES (?, ?)`, [
          userId,
          sourceId,
        ]);
      }
      const [rows] = await pool.execute(
        `SELECT source_id FROM study_bookmarks WHERE user_id = ? ORDER BY created_at DESC`,
        [userId],
      );
      return rows.map((r) => r.source_id);
    },

    /** @param {string} userId @param {string} sourceId */
    async toggleOfflineSource(userId, sourceId) {
      const [existing] = await pool.execute(
        `SELECT 1 FROM study_offline_sources WHERE user_id = ? AND source_id = ? LIMIT 1`,
        [userId, sourceId],
      );
      if (existing.length) {
        await pool.execute(
          `DELETE FROM study_offline_sources WHERE user_id = ? AND source_id = ?`,
          [userId, sourceId],
        );
      } else {
        await pool.execute(`INSERT INTO study_offline_sources (user_id, source_id) VALUES (?, ?)`, [
          userId,
          sourceId,
        ]);
      }
      const [rows] = await pool.execute(
        `SELECT source_id FROM study_offline_sources WHERE user_id = ? ORDER BY created_at DESC`,
        [userId],
      );
      return rows.map((r) => r.source_id);
    },

    /** @param {{ id: string, userId: string, targetId: string, targetLabel: string, body: string, createdAt: Date }} note */
    async addNote(note) {
      await pool.execute(
        `INSERT INTO study_notes (id, user_id, target_id, target_label, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [note.id, note.userId, note.targetId, note.targetLabel, note.body, note.createdAt],
      );
      return {
        id: note.id,
        targetId: note.targetId,
        targetLabel: note.targetLabel,
        body: note.body,
        createdAt: note.createdAt.toISOString(),
      };
    },

    /** @param {string} userId @param {string} noteId */
    async deleteNote(userId, noteId) {
      await pool.execute(`DELETE FROM study_notes WHERE id = ? AND user_id = ?`, [noteId, userId]);
    },

    /** @param {{ userId: string, unitId: string, name: string, briefCount: number, sizeKb: number, savedAt: Date }} pack */
    async upsertOfflinePack(pack) {
      await pool.execute(
        `INSERT INTO study_offline_packs (user_id, unit_id, unit_name, brief_count, size_kb, saved_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           unit_name = VALUES(unit_name), brief_count = VALUES(brief_count),
           size_kb = VALUES(size_kb), saved_at = VALUES(saved_at)`,
        [pack.userId, pack.unitId, pack.name, pack.briefCount, pack.sizeKb, pack.savedAt],
      );
      return {
        unitId: pack.unitId,
        name: pack.name,
        briefCount: pack.briefCount,
        sizeKb: pack.sizeKb,
        savedAt: pack.savedAt.toISOString(),
      };
    },

    /** @param {string} userId @param {string} unitId */
    async removeOfflinePack(userId, unitId) {
      await pool.execute(`DELETE FROM study_offline_packs WHERE user_id = ? AND unit_id = ?`, [
        userId,
        unitId,
      ]);
    },

    async listQuizQuestions(unitId = "all") {
      const [rows] =
        unitId && unitId !== "all"
          ? await pool.execute(
              `SELECT * FROM quiz_questions WHERE unit_id = ? ORDER BY sort_order ASC`,
              [unitId],
            )
          : await pool.execute(`SELECT * FROM quiz_questions ORDER BY sort_order ASC`);
      return rows.map((r) => ({
        id: r.id,
        unitId: r.unit_id,
        topic: r.topic,
        type: r.q_type,
        sourceId: r.source_id,
        prompt: r.prompt,
        ...(r.options_json ? { options: parseJson(r.options_json, []) } : {}),
      }));
    },

    /** @param {string} questionId */
    async findQuizQuestionWithKey(questionId) {
      const [rows] = await pool.execute(`SELECT * FROM quiz_questions WHERE id = ? LIMIT 1`, [
        questionId,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id,
        unitId: r.unit_id,
        type: r.q_type,
        sourceId: r.source_id,
        prompt: r.prompt,
        correctOption: r.correct_option,
        keyPoints: parseJson(r.key_points_json, []),
        explanation: r.explanation,
        expected: r.expected_answer,
      };
    },

    /** @param {{ userId: string, questionId: string, unitId: string, correct: boolean }} entry */
    async recordQuizAttempt(entry) {
      await pool.execute(
        `INSERT INTO quiz_attempts (id, user_id, question_id, unit_id, is_correct)
         VALUES (?, ?, ?, ?, ?)`,
        [randomUUID(), entry.userId, entry.questionId, entry.unitId, entry.correct ? 1 : 0],
      );
      await this.touchActivity(entry.userId);
    },

    async listPastPapers() {
      const [rows] = await pool.execute(
        `SELECT id, title, institution, exam_year, unit_id, level, marks, question_text,
                (cached_irac_solution IS NOT NULL AND CHAR_LENGTH(TRIM(cached_irac_solution)) > 0) AS has_cached_solution,
                cached_at
         FROM past_papers
         ORDER BY exam_year DESC, id ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        institution: r.institution,
        year: Number(r.exam_year),
        unitId: r.unit_id,
        level: r.level,
        marks: Number(r.marks),
        question: r.question_text,
        hasCachedSolution: Boolean(Number(r.has_cached_solution)),
        cachedAt: r.cached_at ? new Date(r.cached_at).toISOString() : null,
      }));
    },

    /** @param {string} paperId */
    async findPastPaperKey(paperId) {
      const [rows] = await pool.execute(`SELECT * FROM past_papers WHERE id = ? LIMIT 1`, [
        paperId,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id,
        title: r.title,
        question: r.question_text,
        unitId: r.unit_id,
        authorities: parseJson(r.authorities_json, []),
        outline: parseJson(r.outline_json, []),
        cachedIracSolution: r.cached_irac_solution ?? null,
        cachedAt: r.cached_at ? new Date(r.cached_at).toISOString() : null,
      };
    },

    /**
     * Save or overwrite the cached verified IRAC solution for a past-paper question.
     * @param {string} paperId
     * @param {string} solutionMarkdown
     * @param {Date} [at]
     */
    async savePastPaperSolution(paperId, solutionMarkdown, at = new Date()) {
      const clean = String(solutionMarkdown ?? "").trim();
      const [res] = await pool.execute(
        `UPDATE past_papers SET cached_irac_solution = ?, cached_at = ? WHERE id = ?`,
        [clean, at, paperId],
      );
      return Number(res?.affectedRows ?? 0) > 0;
    },

    async listTopics() {
      const [rows] = await pool.execute(`SELECT * FROM study_topics`);
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        unitId: r.unit_id,
        sourceIds: parseJson(r.source_ids_json, []),
        issue: r.issue,
        rule: r.rule_text,
        application: r.application_text,
        bench: parseJson(r.bench_json, []),
        counter: parseJson(r.counter_json, []),
      }));
    },

    // ---- Hybrid retrieval support (migration 018) ---------------------------------------

    /**
     * All stored vectors for one embedding model (unit-length Float32Array each).
     * @param {{ model: string }} opts
     * @returns {Promise<Array<{ kind: "source" | "brief" | "topic", id: string, contentHash: string, vector: Float32Array }>>}
     */
    async listEmbeddings({ model }) {
      const [rows] = await pool.execute(
        `SELECT ref_kind, ref_id, content_hash, embedding FROM legal_source_embeddings WHERE model = ?`,
        [model],
      );
      return rows.map((r) => ({
        kind: r.ref_kind,
        id: r.ref_id,
        contentHash: r.content_hash,
        vector: unpackVector(r.embedding),
      }));
    },

    /**
     * Lightweight map of `kind:id` -> content_hash so the CLI can skip unchanged rows.
     * @param {{ model: string }} opts
     * @returns {Promise<Map<string, string>>}
     */
    async listEmbeddingHashes({ model }) {
      const [rows] = await pool.execute(
        `SELECT ref_kind, ref_id, content_hash FROM legal_source_embeddings WHERE model = ?`,
        [model],
      );
      return new Map(rows.map((r) => [`${r.ref_kind}:${r.ref_id}`, r.content_hash]));
    },

    /**
     * @param {Array<{ kind: "source" | "brief" | "topic", id: string, model: string, dimensions: number, contentHash: string, vector: Float32Array }>} items
     */
    async upsertEmbeddings(items) {
      for (const it of items) {
        await pool.execute(
          `INSERT INTO legal_source_embeddings (ref_kind, ref_id, model, dimensions, content_hash, embedding)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE dimensions = VALUES(dimensions), content_hash = VALUES(content_hash),
             embedding = VALUES(embedding)`,
          [it.kind, it.id, it.model, it.dimensions, it.contentHash, packVector(it.vector)],
        );
      }
    },

    /**
     * Remove vectors whose source row no longer exists.
     * @param {{ model: string, validKeys: Set<string> }} opts
     * @returns {Promise<number>} rows removed
     */
    async pruneEmbeddings({ model, validKeys }) {
      const existing = await this.listEmbeddingHashes({ model });
      let removed = 0;
      for (const key of existing.keys()) {
        if (validKeys.has(key)) continue;
        const [kind, ...rest] = key.split(":");
        await pool.execute(
          `DELETE FROM legal_source_embeddings WHERE ref_kind = ? AND ref_id = ? AND model = ?`,
          [kind, rest.join(":"), model],
        );
        removed += 1;
      }
      return removed;
    },

    /**
     * MySQL FULLTEXT (natural language mode) across sources, case briefs and topics.
     * @param {{ query: string, unitId?: string | null, limit?: number }} opts
     * @returns {Promise<Array<{ kind: "source" | "brief" | "topic", id: string, score: number }>>}
     */
    async searchFulltext({ query, unitId = null, limit = 20 }) {
      const q = String(query ?? "")
        .trim()
        .slice(0, 500);
      if (!q) return [];
      const unitSql = unitId && unitId !== "all" ? " AND unit_id = ?" : "";
      const unitArgs = unitSql ? [unitId] : [];
      const cap = Math.max(1, Math.min(Number(limit) || 20, 50));
      const [rows] = await pool.query(
        `(SELECT 'source' AS kind, id,
                 MATCH(title, short_label, citation, principle, ratio, excerpt) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
            FROM legal_sources
           WHERE MATCH(title, short_label, citation, principle, ratio, excerpt) AGAINST (? IN NATURAL LANGUAGE MODE)${unitSql})
         UNION ALL
         (SELECT 'brief' AS kind, id,
                 MATCH(case_name, citation, facts, holding, ratio_decidendi) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
            FROM case_briefs
           WHERE MATCH(case_name, citation, facts, holding, ratio_decidendi) AGAINST (? IN NATURAL LANGUAGE MODE)${unitSql})
         UNION ALL
         (SELECT 'topic' AS kind, id,
                 MATCH(title, issue, rule_text) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
            FROM study_topics
           WHERE MATCH(title, issue, rule_text) AGAINST (? IN NATURAL LANGUAGE MODE)${unitSql})
         ORDER BY score DESC LIMIT ${cap}`,
        [q, q, ...unitArgs, q, q, ...unitArgs, q, q, ...unitArgs],
      );
      return rows.map((r) => ({ kind: r.kind, id: r.id, score: Number(r.score) }));
    },

    /** @param {string} topicId */
    async findTopicById(topicId) {
      const [rows] = await pool.execute(`SELECT * FROM study_topics WHERE id = ? LIMIT 1`, [
        topicId,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id,
        title: r.title,
        unitId: r.unit_id,
        sourceIds: parseJson(r.source_ids_json, []),
        issue: r.issue,
        rule: r.rule_text,
        application: r.application_text,
        bench: parseJson(r.bench_json, []),
        counter: parseJson(r.counter_json, []),
      };
    },

    /** @param {string} userId */
    async listFlashcards(userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM flashcards WHERE user_id = ? ORDER BY due_at ASC`,
        [userId],
      );
      return rows.map(mapFlashcardRow);
    },

    /** @param {string} userId @param {string} cardId */
    async findFlashcard(userId, cardId) {
      const [rows] = await pool.execute(
        `SELECT * FROM flashcards WHERE user_id = ? AND id = ? LIMIT 1`,
        [userId, cardId],
      );
      return rows[0] ? mapFlashcardRow(rows[0]) : null;
    },

    /** @param {string} userId */
    async countFlashcards(userId) {
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM flashcards WHERE user_id = ?`,
        [userId],
      );
      return Number(rows[0]?.cnt ?? 0);
    },

    /** @param {string} userId @param {any} card */
    async insertFlashcard(userId, card) {
      await pool.execute(
        `INSERT IGNORE INTO flashcards
          (user_id, id, unit_id, front, back_ratio, back_section, back_citation, source_id, is_custom, due_at, interval_days, content_hash, pinned)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          card.id,
          card.unitId,
          card.front,
          card.back.ratio,
          card.back.section ?? null,
          card.back.citation,
          card.sourceId ?? null,
          card.custom ? 1 : 0,
          new Date(card.dueAt),
          card.intervalDays ?? 0,
          card.contentHash ?? null,
          card.pinned || card.custom ? 1 : 0,
        ],
      );
      return this.findFlashcard(userId, card.id);
    },

    /**
     * Refresh the text of a corpus-backed card without touching its schedule.
     * @param {string} userId @param {string} cardId
     * @param {{ unitId: string, front: string, back: { ratio: string, section?: string, citation: string }, contentHash: string }} c
     */
    async updateFlashcardContent(userId, cardId, c) {
      await pool.execute(
        `UPDATE flashcards SET unit_id = ?, front = ?, back_ratio = ?, back_section = ?, back_citation = ?, content_hash = ?
         WHERE user_id = ? AND id = ?`,
        [
          c.unitId,
          c.front,
          c.back.ratio,
          c.back.section ?? null,
          c.back.citation,
          c.contentHash,
          userId,
          cardId,
        ],
      );
    },

    /** @param {string} userId @param {string} cardId */
    async pinFlashcard(userId, cardId) {
      await pool.execute(`UPDATE flashcards SET pinned = 1 WHERE user_id = ? AND id = ?`, [
        userId,
        cardId,
      ]);
    },

    /** @param {string} userId @param {string[]} cardIds */
    async deleteFlashcards(userId, cardIds) {
      if (!cardIds.length) return;
      const marks = cardIds.map(() => "?").join(",");
      await pool.execute(`DELETE FROM flashcards WHERE user_id = ? AND id IN (${marks})`, [
        userId,
        ...cardIds,
      ]);
    },

    /** @param {string} userId @param {string} cardId @param {{ intervalDays: number, dueAt: Date, easeFactor?: number, repetitions?: number, lapses?: number, reviewedAt?: Date }} schedule */
    async updateFlashcardSchedule(userId, cardId, schedule) {
      await pool.execute(
        `UPDATE flashcards
           SET interval_days = ?, due_at = ?, ease_factor = ?, repetitions = ?, lapses = ?,
               last_reviewed_at = ?, first_reviewed_at = COALESCE(first_reviewed_at, ?)
         WHERE user_id = ? AND id = ?`,
        [
          schedule.intervalDays,
          schedule.dueAt,
          schedule.easeFactor ?? 2.5,
          schedule.repetitions ?? 0,
          schedule.lapses ?? 0,
          schedule.reviewedAt ?? new Date(),
          schedule.reviewedAt ?? new Date(),
          userId,
          cardId,
        ],
      );
      await this.touchActivity(userId);
      return this.findFlashcard(userId, cardId);
    },

    /** @param {string} userId */
    async touchActivity(userId) {
      await pool.execute(
        `INSERT IGNORE INTO study_activity_days (user_id, activity_date) VALUES (?, CURDATE())`,
        [userId],
      );
    },

    /** @param {{ id: string, userId: string, paperId?: string | null, unitId: string, questionText: string, answerText: string, band: string, score: number, outOf: number, review: Record<string, unknown> }} entry */
    async saveIracAttempt(entry) {
      const createdAt = new Date();
      await pool.execute(
        `INSERT INTO irac_attempts
          (id, user_id, paper_id, unit_id, question_text, answer_text, band, score, out_of, review_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.id,
          entry.userId,
          entry.paperId ?? null,
          entry.unitId,
          entry.questionText,
          entry.answerText,
          entry.band,
          entry.score,
          entry.outOf,
          JSON.stringify(entry.review),
          createdAt,
        ],
      );
      return {
        id: entry.id,
        ...(entry.paperId ? { paperId: entry.paperId } : {}),
        unitId: entry.unitId,
        questionText: entry.questionText,
        answerText: entry.answerText,
        band: entry.band,
        score: entry.score,
        outOf: entry.outOf,
        review: entry.review,
        createdAt: createdAt.toISOString(),
      };
    },

    /** @param {string} userId */
    async listIracAttempts(userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM irac_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
        [userId],
      );
      return rows.map((r) => ({
        id: r.id,
        ...(r.paper_id ? { paperId: r.paper_id } : {}),
        unitId: r.unit_id,
        questionText: r.question_text,
        answerText: r.answer_text,
        band: r.band,
        score: Number(r.score),
        outOf: Number(r.out_of),
        review: parseJson(r.review_json, {}),
        createdAt: toIsoTimestamp(r.created_at),
      }));
    },

    /** @param {string} userId @param {string} attemptId */
    async deleteIracAttempt(userId, attemptId) {
      const [res] = await pool.execute(
        `DELETE FROM irac_attempts WHERE id = ? AND user_id = ?`,
        [attemptId, userId],
      );
      return Number(res.affectedRows ?? 0) > 0;
    },

    /** @param {string} userId */
    async getProgressStats(userId) {
      const [[studiedRows], [attemptRows], [dueRows], [activityRows]] = await Promise.all([
        pool.execute(`SELECT brief_id FROM study_studied_briefs WHERE user_id = ?`, [userId]),
        pool.execute(`SELECT unit_id, is_correct FROM quiz_attempts WHERE user_id = ?`, [userId]),
        pool.execute(
          `SELECT COUNT(*) AS cnt FROM flashcards
            WHERE user_id = ? AND due_at <= NOW(3) AND (last_reviewed_at IS NOT NULL OR interval_days > 0 OR pinned = 1)`,
          [userId],
        ),
        pool.execute(
          `SELECT activity_date FROM study_activity_days WHERE user_id = ? ORDER BY activity_date DESC`,
          [userId],
        ),
      ]);

      return {
        casesStudied: studiedRows.length,
        studiedBriefIds: studiedRows.map((r) => r.brief_id),
        attempts: attemptRows.map((a) => ({
          unitId: a.unit_id,
          correct: Boolean(a.is_correct),
        })),
        dueFlashcards: Number(dueRows[0]?.cnt ?? 0),
        activityDates: activityRows.map((r) => toIsoDate(r.activity_date)),
      };
    },

    // ---- Study Groups -------------------------------------------------------------------------

    /** @param {string} userId */
    async listGroupsForUser(userId) {
      const [rows] = await pool.execute(
        `SELECT g.*
         FROM study_groups g
         JOIN study_group_members m ON m.group_id = g.id
         WHERE m.user_id = ?
         ORDER BY g.created_at DESC`,
        [userId],
      );
      const out = [];
      for (const row of rows) {
        out.push(await hydrateGroup(row, userId));
      }
      return out;
    },

    /** @param {string} groupId @param {string} userId */
    async findGroupForMember(groupId, userId) {
      const [rows] = await pool.execute(
        `SELECT g.*, m.user_id AS member_user_id
         FROM study_groups g
         LEFT JOIN study_group_members m ON m.group_id = g.id AND m.user_id = ?
         WHERE g.id = ?
         LIMIT 1`,
        [userId, groupId],
      );
      const row = rows[0];
      if (!row) return { exists: false, isMember: false, group: null };
      if (!row.member_user_id) return { exists: true, isMember: false, group: null };
      return { exists: true, isMember: true, group: await hydrateGroup(row, userId) };
    },

    /** @param {{ id: string, name: string, unitId: string, inviteCode: string, ownerId: string }} input */
    async createGroup(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO study_groups (id, name, unit_id, invite_code, owner_id)
           VALUES (?, ?, ?, ?, ?)`,
          [input.id, input.name, input.unitId, input.inviteCode, input.ownerId],
        );
        await conn.execute(
          `INSERT INTO study_group_members (group_id, user_id, member_role)
           VALUES (?, ?, 'owner')`,
          [input.id, input.ownerId],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      const { group } = await this.findGroupForMember(input.id, input.ownerId);
      return group;
    },

    /** @param {string} inviteCode @param {string} userId */
    async joinGroupByCode(inviteCode, userId) {
      const [rows] = await pool.execute(
        `SELECT * FROM study_groups WHERE invite_code = ? LIMIT 1`,
        [inviteCode],
      );
      const g = rows[0];
      if (!g) return null;
      await pool.execute(
        `INSERT IGNORE INTO study_group_members (group_id, user_id, member_role)
         VALUES (?, ?, 'member')`,
        [g.id, userId],
      );
      return hydrateGroup(g, userId);
    },

    /** @param {string} groupId @param {string} userId */
    async leaveGroup(groupId, userId) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `DELETE FROM study_group_members WHERE group_id = ? AND user_id = ?`,
          [groupId, userId],
        );
        await conn.execute(
          `UPDATE study_group_moots
           SET seat_appellant = IF(seat_appellant = ?, NULL, seat_appellant),
               seat_respondent = IF(seat_respondent = ?, NULL, seat_respondent),
               seat_bench = IF(seat_bench = ?, NULL, seat_bench)
           WHERE group_id = ? AND status = 'setup'`,
          [userId, userId, userId, groupId],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },

    /** @param {string} groupId */
    async deleteGroup(groupId) {
      await pool.execute(`DELETE FROM study_groups WHERE id = ?`, [groupId]);
    },

    /** @param {string} groupId @param {string} fromUserId @param {string} toUserId */
    async transferGroupOwnership(groupId, fromUserId, toUserId) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `UPDATE study_group_members SET member_role = 'member' WHERE group_id = ? AND user_id = ?`,
          [groupId, fromUserId],
        );
        await conn.execute(
          `UPDATE study_group_members SET member_role = 'owner' WHERE group_id = ? AND user_id = ?`,
          [groupId, toUserId],
        );
        await conn.execute(`UPDATE study_groups SET owner_id = ? WHERE id = ?`, [
          toUserId,
          groupId,
        ]);
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },

    /** @param {string} groupId @param {string} readingId @param {string} userId */
    async toggleGroupReading(groupId, readingId, userId) {
      const [readingRows] = await pool.execute(
        `SELECT id FROM study_group_readings WHERE id = ? AND group_id = ? LIMIT 1`,
        [readingId, groupId],
      );
      if (!readingRows.length) return null;
      const [existing] = await pool.execute(
        `SELECT 1 FROM study_group_reading_done WHERE reading_id = ? AND user_id = ? LIMIT 1`,
        [readingId, userId],
      );
      if (existing.length) {
        await pool.execute(
          `DELETE FROM study_group_reading_done WHERE reading_id = ? AND user_id = ?`,
          [readingId, userId],
        );
      } else {
        await pool.execute(
          `INSERT IGNORE INTO study_group_reading_done (reading_id, user_id) VALUES (?, ?)`,
          [readingId, userId],
        );
      }
      return (await this.findGroupForMember(groupId, userId)).group;
    },

    /** @param {string} groupId @param {string} title @param {string} userId */
    async addGroupReading(groupId, title, userId) {
      await pool.execute(
        `INSERT INTO study_group_readings (id, group_id, title) VALUES (?, ?, ?)`,
        [randomUUID(), groupId, title],
      );
      return (await this.findGroupForMember(groupId, userId)).group;
    },

    /** @param {{ groupId: string, authorId: string, authorName: string, text: string, briefId?: string }} input */
    async addGroupNote(input) {
      await pool.execute(
        `INSERT INTO study_group_notes (id, group_id, author_id, author_name, brief_id, body)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          input.groupId,
          input.authorId,
          input.authorName,
          input.briefId ?? null,
          input.text,
        ],
      );
      return (await this.findGroupForMember(input.groupId, input.authorId)).group;
    },

    /** @param {{ groupId: string, authorId: string, authorName: string, text: string, sourceId?: string }} input */
    async postGroupMessage(input) {
      await pool.execute(
        `INSERT INTO study_group_messages (id, group_id, author_id, author_name, body, source_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          input.groupId,
          input.authorId,
          input.authorName,
          input.text,
          input.sourceId ?? null,
        ],
      );
      return (await this.findGroupForMember(input.groupId, input.authorId)).group;
    },

    /** @param {{ groupId: string, authorId: string, front: string, back: string }} input */
    async addGroupCard(input) {
      await pool.execute(
        `INSERT INTO study_group_cards (id, group_id, author_id, front, back)
         VALUES (?, ?, ?, ?, ?)`,
        [randomUUID(), input.groupId, input.authorId, input.front, input.back],
      );
      return (await this.findGroupForMember(input.groupId, input.authorId)).group;
    },

    /** @param {{ groupId: string, cardId: string, userId: string, correct: boolean }} input */
    async reviewGroupCard(input) {
      const [cards] = await pool.execute(
        `SELECT id FROM study_group_cards WHERE id = ? AND group_id = ? LIMIT 1`,
        [input.cardId, input.groupId],
      );
      if (!cards.length) return null;
      await pool.execute(
        `INSERT INTO study_group_card_reviews (card_id, user_id, is_correct)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE is_correct = VALUES(is_correct), reviewed_at = CURRENT_TIMESTAMP(3)`,
        [input.cardId, input.userId, input.correct ? 1 : 0],
      );
      return (await this.findGroupForMember(input.groupId, input.userId)).group;
    },

    /** @param {{ groupId: string, problemId: string, title: string, issue: string, userId: string }} input */
    async startGroupMoot(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(`SELECT id FROM study_groups WHERE id = ? FOR UPDATE`, [input.groupId]);
        const [openRows] = await conn.execute(
          `SELECT id FROM study_group_moots
           WHERE group_id = ? AND status IN ('setup', 'active', 'judging')
           LIMIT 1`,
          [input.groupId],
        );
        if (!openRows.length) {
          await conn.execute(
            `INSERT INTO study_group_moots (id, group_id, problem_id, title, issue, total_turns, status)
             VALUES (?, ?, ?, ?, ?, 4, 'setup')`,
            [randomUUID(), input.groupId, input.problemId, input.title, input.issue],
          );
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return (await this.findGroupForMember(input.groupId, input.userId)).group;
    },

    /** @param {string} groupId @param {string} mootId */
    async findGroupMootRow(groupId, mootId) {
      const [rows] = await pool.execute(
        `SELECT * FROM study_group_moots WHERE id = ? AND group_id = ? LIMIT 1`,
        [mootId, groupId],
      );
      if (!rows[0]) return null;
      const [turns] = await pool.execute(
        `SELECT * FROM study_group_moot_turns WHERE moot_id = ? ORDER BY turn_number ASC`,
        [mootId],
      );
      return { row: rows[0], turns };
    },

    /** @param {string} groupId @param {string} memberId */
    async isGroupMember(groupId, memberId) {
      const [rows] = await pool.execute(
        `SELECT 1 FROM study_group_members WHERE group_id = ? AND user_id = ? LIMIT 1`,
        [groupId, memberId],
      );
      return rows.length > 0;
    },

    /** @param {string} groupId @param {string} mootId @param {"appellant"|"respondent"|"bench"} seat @param {string | null} targetUserId @param {string} viewerId */
    async setGroupMootSeat(groupId, mootId, seat, targetUserId, viewerId) {
      const column =
        seat === "appellant"
          ? "seat_appellant"
          : seat === "respondent"
            ? "seat_respondent"
            : "seat_bench";
      await pool.execute(
        `UPDATE study_group_moots SET ${column} = ? WHERE id = ? AND group_id = ?`,
        [targetUserId, mootId, groupId],
      );
      return (await this.findGroupForMember(groupId, viewerId)).group;
    },

    /** @param {string} groupId @param {string} mootId @param {string} viewerId */
    async beginGroupMoot(groupId, mootId, viewerId) {
      await pool.execute(
        `UPDATE study_group_moots SET status = 'active' WHERE id = ? AND group_id = ? AND status = 'setup'`,
        [mootId, groupId],
      );
      return (await this.findGroupForMember(groupId, viewerId)).group;
    },

    /** @param {string} groupId @param {string} mootId @param {string} viewerId */
    async closeGroupMoot(groupId, mootId, viewerId) {
      await pool.execute(
        `UPDATE study_group_moots SET status = 'closed' WHERE id = ? AND group_id = ? AND status IN ('setup', 'active', 'judging')`,
        [mootId, groupId],
      );
      return (await this.findGroupForMember(groupId, viewerId)).group;
    },

    /** @param {{ groupId: string, mootId: string, turnNumber: number, side: string, authorId: string, body: string, benchQuestion: string, demoDraft: boolean, nextStatus: string, viewerId: string }} input */
    async addGroupMootTurn(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `INSERT INTO study_group_moot_turns (id, moot_id, turn_number, side, author_id, body, bench_question, is_demo_draft)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            randomUUID(),
            input.mootId,
            input.turnNumber,
            input.side,
            input.authorId,
            input.body,
            input.benchQuestion,
            input.demoDraft ? 1 : 0,
          ],
        );
        await conn.execute(
          `UPDATE study_group_moots SET status = ? WHERE id = ? AND group_id = ?`,
          [input.nextStatus, input.mootId, input.groupId],
        );
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return (await this.findGroupForMember(input.groupId, input.viewerId)).group;
    },

    /** @param {{ groupId: string, mootId: string, appellantScore: number, respondentScore: number, comment: string, winner: string, demoDraft: boolean, viewerId: string }} input */
    async saveGroupMootVerdict(input) {
      await pool.execute(
        `UPDATE study_group_moots
         SET status = 'complete',
             verdict_appellant_score = ?,
             verdict_respondent_score = ?,
             verdict_comment = ?,
             verdict_winner = ?,
             verdict_demo_draft = ?
         WHERE id = ? AND group_id = ?`,
        [
          input.appellantScore,
          input.respondentScore,
          input.comment,
          input.winner,
          input.demoDraft ? 1 : 0,
          input.mootId,
          input.groupId,
        ],
      );
      return (await this.findGroupForMember(input.groupId, input.viewerId)).group;
    },
  };
}
