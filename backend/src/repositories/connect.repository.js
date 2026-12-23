import { randomUUID } from "node:crypto";
import { computeStreakDays } from "../utils/streak.js";

const toIso = (d) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);

function mapProfileRow(row) {
  if (!row) return null;
  const isUnder18 = Boolean(row.is_under_18);
  return {
    userId: row.user_id,
    handle: row.handle,
    institutionId: row.institution_id ?? null,
    institutionName: row.institution_name ?? null,
    studyLevel: row.study_level ?? null,
    region: row.region ?? row.institution_region ?? null,
    bio: row.bio ?? "",
    verified: Boolean(row.verified_at),
    verifiedAt: toIso(row.verified_at),
    isModerator: Boolean(row.is_moderator),
    showRealName: Boolean(row.show_real_name),
    recruiterOptIn: isUnder18 ? false : Boolean(row.recruiter_opt_in),
    isUnder18,
    profilePublic: isUnder18 ? false : Boolean(row.profile_public),
    deletedAt: toIso(row.deleted_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapRoomRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    roomType: row.room_type,
    unitId: row.unit_id ?? null,
    institutionId: row.institution_id ?? null,
    region: row.region ?? null,
    isArchived: Boolean(row.is_archived),
    memberCount: Number(row.member_count ?? 0),
    postCount: Number(row.post_count ?? 0),
    joined: Boolean(row.joined),
    createdAt: toIso(row.created_at),
  };
}

/**
 * Parameterized MySQL 8.4 repository for Onus Connect.
 *
 * @param {import("mysql2/promise").Pool} pool
 */
export function createConnectRepository(pool) {
  return {
    // ---- Profiles & Campus Domain Verification ------------------------------------------

    /** @param {string} userId */
    async findProfileByUserId(userId) {
      const [rows] = await pool.execute(
        `SELECT p.*, i.name AS institution_name, i.region AS institution_region, u.full_name
         FROM connect_profiles p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN institutions i ON i.id = p.institution_id
         WHERE p.user_id = ? AND p.deleted_at IS NULL
         LIMIT 1`,
        [userId],
      );
      if (!rows[0]) return null;
      return { ...mapProfileRow(rows[0]), fullName: rows[0].full_name ?? null };
    },

    /** @param {string} handle */
    async findProfileByHandle(handle) {
      const [rows] = await pool.execute(
        `SELECT p.*, i.name AS institution_name, i.region AS institution_region, u.full_name
         FROM connect_profiles p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN institutions i ON i.id = p.institution_id
         WHERE p.handle = ? AND p.deleted_at IS NULL AND u.status = 'ACTIVE'
         LIMIT 1`,
        [handle.toLowerCase()],
      );
      if (!rows[0]) return null;
      return { ...mapProfileRow(rows[0]), fullName: rows[0].full_name ?? null };
    },

    /** @param {string} domain */
    async findInstitutionByEmailDomain(domain) {
      const [rows] = await pool.execute(
        `SELECT i.id, i.name, i.slug, i.region
         FROM institution_domains d
         JOIN institutions i ON i.id = d.institution_id
         WHERE d.domain = ?
         LIMIT 1`,
        [domain.toLowerCase()],
      );
      return rows[0] ?? null;
    },

    /** @param {string} id */
    async findInstitutionById(id) {
      const [rows] = await pool.execute(
        `SELECT id, name, slug, region FROM institutions WHERE id = ? LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    },

    /** @param {string} userId @param {Record<string, any>} data */
    async upsertProfile(userId, data) {
      const [existing] = await pool.execute(
        `SELECT user_id FROM connect_profiles WHERE user_id = ? LIMIT 1`,
        [userId],
      );
      if (!existing.length) {
        await pool.execute(
          `INSERT INTO connect_profiles
            (user_id, handle, institution_id, study_level, region, bio, verified_at,
             show_real_name, recruiter_opt_in, is_under_18, profile_public)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            data.handle,
            data.institutionId ?? null,
            data.studyLevel ?? null,
            data.region ?? null,
            data.bio ?? "",
            data.verifiedAt ?? null,
            data.showRealName ? 1 : 0,
            data.recruiterOptIn ? 1 : 0,
            data.isUnder18 ? 1 : 0,
            data.profilePublic === false ? 0 : 1,
          ],
        );
      } else {
        const sets = [];
        const params = [];
        const map = {
          handle: "handle",
          institutionId: "institution_id",
          studyLevel: "study_level",
          region: "region",
          bio: "bio",
          verifiedAt: "verified_at",
          showRealName: "show_real_name",
          recruiterOptIn: "recruiter_opt_in",
          isUnder18: "is_under_18",
          profilePublic: "profile_public",
          isModerator: "is_moderator",
          deletedAt: "deleted_at",
        };
        for (const [k, col] of Object.entries(map)) {
          if (data[k] !== undefined) {
            sets.push(`${col} = ?`);
            if (
              k === "showRealName" ||
              k === "recruiterOptIn" ||
              k === "isUnder18" ||
              k === "profilePublic" ||
              k === "isModerator"
            ) {
              params.push(data[k] ? 1 : 0);
            } else {
              params.push(data[k]);
            }
          }
        }
        if (sets.length) {
          params.push(userId);
          await pool.execute(
            `UPDATE connect_profiles SET ${sets.join(", ")} WHERE user_id = ?`,
            params,
          );
        }
      }
      return this.findProfileByUserId(userId);
    },

    // ---- Rooms & Posts -------------------------------------------------------------------

    /** @param {{ type?: string, userId: string, includeArchived?: boolean }} input */
    async listRooms({ type = "all", userId, includeArchived = false }) {
      const clauses = [];
      const params = [userId];
      if (!includeArchived) clauses.push("r.is_archived = 0");
      if (type && type !== "all") {
        clauses.push("r.room_type = ?");
        params.push(type);
      }
      const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      const [rows] = await pool.execute(
        `SELECT r.*,
                (SELECT COUNT(*) FROM connect_room_members m WHERE m.room_id = r.id) AS member_count,
                (SELECT COUNT(*) FROM connect_posts p WHERE p.room_id = r.id AND p.status = 'active') AS post_count,
                EXISTS(SELECT 1 FROM connect_room_members m2 WHERE m2.room_id = r.id AND m2.user_id = ?) AS joined
         FROM connect_rooms r
         ${where}
         ORDER BY FIELD(r.room_type, 'unit', 'campus', 'region'), r.name ASC`,
        params,
      );
      return rows.map(mapRoomRow);
    },

    /** @param {string} roomId */
    async findRoomById(roomId) {
      const [rows] = await pool.execute(`SELECT * FROM connect_rooms WHERE id = ? LIMIT 1`, [
        roomId,
      ]);
      return rows[0] ? mapRoomRow(rows[0]) : null;
    },

    /** @param {string} roomId @param {string} userId */
    async joinRoom(roomId, userId) {
      await pool.execute(
        `INSERT IGNORE INTO connect_room_members (room_id, user_id) VALUES (?, ?)`,
        [roomId, userId],
      );
    },

    /** @param {string} roomId @param {string} userId */
    async leaveRoom(roomId, userId) {
      await pool.execute(`DELETE FROM connect_room_members WHERE room_id = ? AND user_id = ?`, [
        roomId,
        userId,
      ]);
    },

    /** @param {{ roomId: string, viewerId: string, limit?: number }} input */
    async listPosts({ roomId, viewerId, limit = 60 }) {
      const safeLimit = Math.min(100, Math.max(1, Number(limit) || 60));
      const [rows] = await pool.execute(
        `SELECT p.*,
                cp.handle AS author_handle,
                cp.study_level AS author_study_level,
                cp.verified_at AS author_verified_at,
                cp.is_under_18 AS author_under_18,
                cp.show_real_name AS author_show_real_name,
                u.full_name AS author_full_name,
                i.name AS author_institution,
                ls.title AS source_title,
                ls.citation AS source_citation,
                (SELECT COUNT(*) FROM connect_post_reactions r1 WHERE r1.post_id = p.id AND r1.reaction = 'helpful') AS helpful_count,
                (SELECT COUNT(*) FROM connect_post_reactions r2 WHERE r2.post_id = p.id AND r2.reaction = 'insightful') AS insightful_count,
                EXISTS(SELECT 1 FROM connect_post_reactions r3 WHERE r3.post_id = p.id AND r3.user_id = ? AND r3.reaction = 'helpful') AS my_helpful,
                EXISTS(SELECT 1 FROM connect_post_reactions r4 WHERE r4.post_id = p.id AND r4.user_id = ? AND r4.reaction = 'insightful') AS my_insightful
         FROM connect_posts p
         LEFT JOIN connect_profiles cp ON cp.user_id = p.author_id
         LEFT JOIN users u ON u.id = p.author_id
         LEFT JOIN institutions i ON i.id = cp.institution_id
         LEFT JOIN legal_sources ls ON ls.id = p.source_id
         WHERE p.room_id = ?
           AND p.status = 'active'
           AND (
             p.author_id IS NULL OR (
               NOT EXISTS (SELECT 1 FROM connect_blocks b WHERE b.blocker_id = ? AND b.blocked_id = p.author_id)
               AND NOT EXISTS (SELECT 1 FROM connect_blocks b2 WHERE b2.blocker_id = p.author_id AND b2.blocked_id = ?)
             )
           )
         ORDER BY p.created_at DESC
         LIMIT ${safeLimit}`,
        [viewerId, viewerId, roomId, viewerId, viewerId],
      );
      return rows.map((r) => ({
        id: r.id,
        roomId: r.room_id,
        parentPostId: r.parent_post_id ?? null,
        kind: r.kind,
        title: r.title ?? null,
        body: r.body,
        sourceId: r.source_id ?? null,
        sourceLabel: r.source_title ? `${r.source_title} (${r.source_citation})` : null,
        authorId: r.author_id === viewerId ? "me" : r.author_id,
        authorHandle: r.author_handle ?? "student",
        authorRealName:
          !r.author_under_18 && r.author_show_real_name ? (r.author_full_name ?? null) : null,
        authorInstitution: r.author_institution ?? null,
        authorStudyLevel: r.author_study_level ?? null,
        authorVerified: Boolean(r.author_verified_at),
        helpfulCount: Number(r.helpful_count ?? 0),
        insightfulCount: Number(r.insightful_count ?? 0),
        myReactions: [
          ...(r.my_helpful ? ["helpful"] : []),
          ...(r.my_insightful ? ["insightful"] : []),
        ],
        createdAt: toIso(r.created_at),
      }));
    },

    /** @param {string} postId */
    async findPostById(postId) {
      const [rows] = await pool.execute(
        `SELECT p.*, r.unit_id AS room_unit_id
         FROM connect_posts p
         JOIN connect_rooms r ON r.id = p.room_id
         WHERE p.id = ? LIMIT 1`,
        [postId],
      );
      return rows[0] ?? null;
    },

    /** @param {{ id: string, roomId: string, authorId: string, parentPostId?: string | null, kind: string, title?: string | null, body: string, sourceId?: string | null }} input */
    async createPost(input) {
      await pool.execute(
        `INSERT INTO connect_posts (id, room_id, author_id, parent_post_id, kind, title, body, source_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.roomId,
          input.authorId,
          input.parentPostId ?? null,
          input.kind,
          input.title ?? null,
          input.body,
          input.sourceId ?? null,
        ],
      );
      const list = await this.listPosts({
        roomId: input.roomId,
        viewerId: input.authorId,
        limit: 20,
      });
      return list.find((p) => p.id === input.id) ?? null;
    },

    /** @param {string} postId @param {string} status */
    async updatePostStatus(postId, status) {
      await pool.execute(`UPDATE connect_posts SET status = ? WHERE id = ?`, [status, postId]);
    },

    /** @param {{ postId: string, userId: string, reaction: "helpful" | "insightful" }} input */
    async togglePostReaction({ postId, userId, reaction }) {
      const [existing] = await pool.execute(
        `SELECT 1 FROM connect_post_reactions WHERE post_id = ? AND user_id = ? AND reaction = ? LIMIT 1`,
        [postId, userId, reaction],
      );
      let active;
      if (existing.length) {
        await pool.execute(
          `DELETE FROM connect_post_reactions WHERE post_id = ? AND user_id = ? AND reaction = ?`,
          [postId, userId, reaction],
        );
        active = false;
      } else {
        await pool.execute(
          `INSERT IGNORE INTO connect_post_reactions (post_id, user_id, reaction) VALUES (?, ?, ?)`,
          [postId, userId, reaction],
        );
        active = true;
      }
      const [counts] = await pool.execute(
        `SELECT
           SUM(reaction = 'helpful') AS helpful_count,
           SUM(reaction = 'insightful') AS insightful_count
         FROM connect_post_reactions WHERE post_id = ?`,
        [postId],
      );
      return {
        active,
        helpfulCount: Number(counts[0]?.helpful_count ?? 0),
        insightfulCount: Number(counts[0]?.insightful_count ?? 0),
      };
    },

    // ---- Blocks & Reports ----------------------------------------------------------------

    /** @param {string} userId */
    async listBlocks(userId) {
      const [rows] = await pool.execute(
        `SELECT b.blocked_id, b.created_at, cp.handle
         FROM connect_blocks b
         LEFT JOIN connect_profiles cp ON cp.user_id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`,
        [userId],
      );
      return rows.map((r) => ({
        userId: r.blocked_id,
        handle: r.handle ?? "student",
        createdAt: toIso(r.created_at),
      }));
    },

    /** @param {string} blockerId @param {string} blockedId */
    async addBlock(blockerId, blockedId) {
      await pool.execute(
        `INSERT IGNORE INTO connect_blocks (blocker_id, blocked_id) VALUES (?, ?)`,
        [blockerId, blockedId],
      );
    },

    /** @param {string} blockerId @param {string} blockedId */
    async removeBlock(blockerId, blockedId) {
      await pool.execute(`DELETE FROM connect_blocks WHERE blocker_id = ? AND blocked_id = ?`, [
        blockerId,
        blockedId,
      ]);
    },

    /** @param {string} userA @param {string} userB */
    async isBlockedEitherWay(userA, userB) {
      const [rows] = await pool.execute(
        `SELECT 1 FROM connect_blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)
         LIMIT 1`,
        [userA, userB, userB, userA],
      );
      return rows.length > 0;
    },

    /** @param {{ id: string, targetType: string, targetId: string, targetUserId?: string | null, reporterId: string, reason: string, notes: string }} input */
    async createReport(input) {
      await pool.execute(
        `INSERT INTO connect_reports (id, target_type, target_id, target_user_id, reporter_id, reason, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
        [
          input.id,
          input.targetType,
          input.targetId,
          input.targetUserId ?? null,
          input.reporterId,
          input.reason,
          input.notes,
        ],
      );
      return { id: input.id, status: "open" };
    },

    // ---- Reputation (M3 expands writes; M1 reads for profile) ---------------------------

    /** @param {string} userId */
    async listReputationByUser(userId) {
      const [rows] = await pool.execute(
        `SELECT unit_id, COALESCE(SUM(points), 0) AS points
         FROM connect_reputation_events
         WHERE user_id = ?
         GROUP BY unit_id`,
        [userId],
      );
      return rows.map((r) => ({ unitId: r.unit_id, points: Number(r.points) }));
    },

    // ---- DPA 2019 Export & Delete --------------------------------------------------------

    /** @param {string} userId */
    async exportUserData(userId) {
      const [profile, [posts], [reactions], [blocks], [reports], [entries], [peerReviews], [rep]] =
        await Promise.all([
          this.findProfileByUserId(userId),
          pool.execute(
            `SELECT id, room_id, kind, title, body, source_id, status, created_at FROM connect_posts WHERE author_id = ?`,
            [userId],
          ),
          pool.execute(
            `SELECT post_id, reaction, created_at FROM connect_post_reactions WHERE user_id = ?`,
            [userId],
          ),
          this.listBlocks(userId),
          pool.execute(
            `SELECT id, target_type, target_id, reason, status, created_at FROM connect_reports WHERE reporter_id = ?`,
            [userId],
          ),
          pool.execute(
            `SELECT id, challenge_id, answer_text, irac_score, irac_out_of, irac_band, created_at FROM connect_challenge_entries WHERE user_id = ?`,
            [userId],
          ),
          pool.execute(
            `SELECT id, unit_id, question_text, answer_text, peer_feedback, peer_score, status, created_at FROM connect_peer_reviews WHERE author_id = ? OR reviewer_id = ?`,
            [userId, userId],
          ),
          this.listReputationByUser(userId),
        ]);
      return {
        profile,
        posts,
        reactions,
        blocks,
        reports,
        challengeEntries: entries,
        peerReviews,
        reputation: rep,
      };
    },

    /** @param {string} userId */
    async anonymizeUserOnDelete(userId) {
      await pool.execute(
        `UPDATE connect_profiles
         SET bio = '', show_real_name = 0, recruiter_opt_in = 0, profile_public = 0, deleted_at = NOW(3)
         WHERE user_id = ?`,
        [userId],
      );
      await pool.execute(`DELETE FROM connect_moot_queue WHERE user_id = ?`, [userId]);
      await pool.execute(`DELETE FROM connect_room_members WHERE user_id = ?`, [userId]);
    },

    // ---- Leaderboards (M2) ---------------------------------------------------------------

    /** @param {{ scope: "students" | "universities", period: "weekly" | "all_time", unitId?: string, now?: Date }} input */
    async getLeaderboards({
      scope = "students",
      period = "weekly",
      unitId = "all",
      now = new Date(),
    }) {
      const since = period === "weekly" ? new Date(now.getTime() - 7 * 86_400_000) : null;
      const unitFilter = unitId && unitId !== "all" ? unitId : null;

      const [profiles] = await pool.execute(
        `SELECT u.id AS user_id,
                u.full_name,
                u.email,
                cp.handle,
                COALESCE(cp.study_level, u.study_level) AS study_level,
                COALESCE(cp.institution_id, u.institution_id) AS institution_id,
                COALESCE(i.name, u.institution) AS institution_name
         FROM users u
         LEFT JOIN connect_profiles cp ON cp.user_id = u.id AND cp.deleted_at IS NULL
         LEFT JOIN institutions i ON i.id = COALESCE(cp.institution_id, u.institution_id)
         WHERE u.status = 'ACTIVE'
           AND (cp.verified_at IS NOT NULL OR u.email_verified_at IS NOT NULL)
           AND (cp.user_id IS NULL OR (cp.is_under_18 = 0 AND cp.profile_public = 1))`,
      );
      if (!profiles.length) return [];

      const fallbackHandle = (p) => {
        const raw = String(p.full_name || p.email?.split("@")[0] || "student")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 24);
        return raw || "student";
      };

      const canonicalInstitution = (rawName) => {
        const trimmed = String(rawName || "Kenyan Law School").trim();
        const lower = trimmed.toLowerCase();
        if (lower === "jkuat karen" || lower === "jkuat karen campus") {
          return { key: "jkuat-karen-campus", label: "JKUAT Karen Campus" };
        }
        return { key: lower, label: trimmed };
      };

      const byUser = new Map(
        profiles.map((p) => {
          const { label } = canonicalInstitution(p.institution_name);
          return [
            p.user_id,
            {
              id: p.user_id,
              handle: p.handle || fallbackHandle(p),
              institutionId: p.institution_id ?? null,
              institutionName: label,
              studyLevel: p.study_level ?? "LLB_1",
              mootCount: 0,
              quizCorrect: 0,
              iracCount: 0,
              streakDays: 0,
            },
          ];
        }),
      );

      const soloWhere = ["status = 'complete'"];
      const soloParams = [];
      if (since) {
        soloWhere.push("updated_at >= ?");
        soloParams.push(since);
      }
      if (unitFilter) {
        soloWhere.push("unit_id = ?");
        soloParams.push(unitFilter);
      }
      const [soloRows] = await pool.execute(
        `SELECT user_id, COUNT(*) AS cnt FROM moot_sessions WHERE ${soloWhere.join(" AND ")} GROUP BY user_id`,
        soloParams,
      );
      for (const r of soloRows) {
        const entry = byUser.get(r.user_id);
        if (entry) entry.mootCount += Number(r.cnt ?? 0);
      }

      const grpWhere = ["gm.status = 'complete'"];
      const grpParams = [];
      if (since) {
        grpWhere.push("gm.created_at >= ?");
        grpParams.push(since);
      }
      if (unitFilter) {
        grpWhere.push("sg.unit_id = ?");
        grpParams.push(unitFilter);
      }
      const [grpRows] = await pool.execute(
        `SELECT gm.seat_appellant, gm.seat_respondent
         FROM study_group_moots gm
         JOIN study_groups sg ON sg.id = gm.group_id
         WHERE ${grpWhere.join(" AND ")}`,
        grpParams,
      );
      for (const r of grpRows) {
        if (r.seat_appellant && byUser.has(r.seat_appellant)) {
          byUser.get(r.seat_appellant).mootCount += 1;
        }
        if (
          r.seat_respondent &&
          r.seat_respondent !== r.seat_appellant &&
          byUser.has(r.seat_respondent)
        ) {
          byUser.get(r.seat_respondent).mootCount += 1;
        }
      }

      const quizWhere = ["is_correct = 1"];
      const quizParams = [];
      if (since) {
        quizWhere.push("created_at >= ?");
        quizParams.push(since);
      }
      if (unitFilter) {
        quizWhere.push("unit_id = ?");
        quizParams.push(unitFilter);
      }
      const [quizRows] = await pool.execute(
        `SELECT user_id, COUNT(*) AS cnt FROM quiz_attempts WHERE ${quizWhere.join(" AND ")} GROUP BY user_id`,
        quizParams,
      );
      for (const r of quizRows) {
        const entry = byUser.get(r.user_id);
        if (entry) entry.quizCorrect += Number(r.cnt ?? 0);
      }

      const iracWhere = ["1=1"];
      const iracParams = [];
      if (since) {
        iracWhere.push("created_at >= ?");
        iracParams.push(since);
      }
      if (unitFilter) {
        iracWhere.push("unit_id = ?");
        iracParams.push(unitFilter);
      }
      const [iracRows] = await pool.execute(
        `SELECT user_id, COUNT(*) AS cnt FROM irac_attempts WHERE ${iracWhere.join(" AND ")} GROUP BY user_id`,
        iracParams,
      );
      for (const r of iracRows) {
        const entry = byUser.get(r.user_id);
        if (entry) entry.iracCount += Number(r.cnt ?? 0);
      }

      const today = now.toISOString().slice(0, 10);
      const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
      const [actRows] = await pool.execute(
        `SELECT user_id, activity_date FROM study_activity_days ORDER BY activity_date DESC`,
      );
      const datesByUser = new Map();
      for (const r of actRows) {
        if (!byUser.has(r.user_id)) continue;
        const iso =
          r.activity_date instanceof Date
            ? r.activity_date.toISOString().slice(0, 10)
            : String(r.activity_date).slice(0, 10);
        const arr = datesByUser.get(r.user_id) ?? [];
        arr.push(iso);
        datesByUser.set(r.user_id, arr);
      }
      for (const [uid, dates] of datesByUser) {
        const entry = byUser.get(uid);
        if (entry) entry.streakDays = computeStreakDays(dates, today, yesterday);
      }

      const scoreOf = (e) =>
        e.mootCount * 15 + e.iracCount * 10 + e.quizCorrect * 2 + e.streakDays * 3;

      if (scope === "universities") {
        const byInst = new Map();
        for (const s of byUser.values()) {
          const { key, label } = canonicalInstitution(s.institutionName);
          const prev = byInst.get(key) ?? {
            id: s.institutionId ?? key,
            label,
            institutionName: label,
            points: 0,
            mootCount: 0,
            quizCorrect: 0,
            iracCount: 0,
            streakDays: 0,
          };
          prev.mootCount += s.mootCount;
          prev.quizCorrect += s.quizCorrect;
          prev.iracCount += s.iracCount;
          prev.streakDays = Math.max(prev.streakDays, s.streakDays);
          prev.points += scoreOf(s);
          byInst.set(key, prev);
        }
        return [...byInst.values()]
          .sort((a, b) => b.points - a.points || a.label.localeCompare(b.label))
          .slice(0, 50)
          .map((row, idx) => ({ rank: idx + 1, ...row }));
      }

      return [...byUser.values()]
        .map((s) => ({
          id: s.handle,
          label: `@${s.handle}`,
          institutionName: s.institutionName,
          studyLevel: s.studyLevel,
          points: scoreOf(s),
          mootCount: s.mootCount,
          quizCorrect: s.quizCorrect,
          iracCount: s.iracCount,
          streakDays: s.streakDays,
        }))
        .filter((s) => s.points > 0)
        .sort((a, b) => b.points - a.points || a.label.localeCompare(b.label))
        .slice(0, 10)
        .map((row, idx) => ({ rank: idx + 1, ...row }));
    },

    // ---- Reputation & Case of the Week (M3) ----------------------------------------------

    /** @param {{ userId: string, unitId: string, sourceType: string, sourceRefId: string, points: number }} input */
    async grantReputation(input) {
      await pool.execute(
        `INSERT INTO connect_reputation_events (id, user_id, unit_id, source_type, source_ref_id, points)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE points = VALUES(points)`,
        [
          randomUUID(),
          input.userId,
          input.unitId,
          input.sourceType,
          input.sourceRefId,
          input.points,
        ],
      );
    },

    /** @param {{ userId: string, sourceType: string, sourceRefId: string }} input */
    async revokeReputation(input) {
      await pool.execute(
        `DELETE FROM connect_reputation_events
         WHERE user_id = ? AND source_type = ? AND source_ref_id = ?`,
        [input.userId, input.sourceType, input.sourceRefId],
      );
    },

    /** @param {string} viewerId @param {Date} [now] */
    async listChallenges(viewerId, now = new Date()) {
      const [rows] = await pool.execute(
        `SELECT c.*, cb.case_name AS brief_name, cb.citation AS brief_citation,
                (SELECT COUNT(*) FROM connect_challenge_entries e WHERE e.challenge_id = c.id AND e.status = 'active') AS entry_count
         FROM connect_challenges c
         LEFT JOIN case_briefs cb ON cb.id = c.brief_id
         ORDER BY c.starts_at DESC
         LIMIT 25`,
      );
      const out = [];
      for (const r of rows) {
        const startsAt = new Date(r.starts_at);
        const endsAt = new Date(r.ends_at);
        const status = r.cancelled
          ? "cancelled"
          : now < startsAt
            ? "scheduled"
            : now <= endsAt
              ? "active"
              : "closed";
        const [myRows] = await pool.execute(
          `SELECT e.*, cp.handle AS author_handle, i.name AS author_institution,
                  (SELECT COUNT(*) FROM connect_challenge_votes v WHERE v.entry_id = e.id) AS vote_count,
                  EXISTS(SELECT 1 FROM connect_challenge_votes v2 WHERE v2.entry_id = e.id AND v2.voter_id = ?) AS my_vote
           FROM connect_challenge_entries e
           LEFT JOIN connect_profiles cp ON cp.user_id = e.user_id
           LEFT JOIN institutions i ON i.id = cp.institution_id
           WHERE e.challenge_id = ? AND e.user_id = ? AND e.status = 'active'
           LIMIT 1`,
          [viewerId, r.id, viewerId],
        );
        const me = myRows[0];
        out.push({
          id: r.id,
          briefId: r.brief_id,
          briefName: r.brief_name ?? null,
          briefCitation: r.brief_citation ?? null,
          unitId: r.unit_id,
          title: r.title,
          prompt: r.prompt,
          startsAt: toIso(r.starts_at),
          endsAt: toIso(r.ends_at),
          cancelled: Boolean(r.cancelled),
          status,
          entryCount: Number(r.entry_count ?? 0),
          myEntry: me
            ? {
                id: me.id,
                challengeId: me.challenge_id,
                authorHandle: me.author_handle ?? "me",
                authorInstitution: me.author_institution ?? null,
                answerText: me.answer_text,
                iracScore: Number(me.irac_score),
                iracOutOf: Number(me.irac_out_of),
                iracBand: me.irac_band,
                isFeatured: Boolean(me.is_featured),
                voteCount: Number(me.vote_count ?? 0),
                myVote: Boolean(me.my_vote),
                createdAt: toIso(me.created_at),
              }
            : null,
        });
      }
      return out;
    },

    /** @param {string} challengeId @param {string} viewerId @param {Date} [now] */
    async getChallengeDetail(challengeId, viewerId, now = new Date()) {
      const list = await this.listChallenges(viewerId, now);
      const challenge = list.find((c) => c.id === challengeId);
      if (!challenge) return null;
      const [entries] = await pool.execute(
        `SELECT e.*, cp.handle AS author_handle, i.name AS author_institution,
                (SELECT COUNT(*) FROM connect_challenge_votes v WHERE v.entry_id = e.id) AS vote_count,
                EXISTS(SELECT 1 FROM connect_challenge_votes v2 WHERE v2.entry_id = e.id AND v2.voter_id = ?) AS my_vote
         FROM connect_challenge_entries e
         LEFT JOIN connect_profiles cp ON cp.user_id = e.user_id
         LEFT JOIN institutions i ON i.id = cp.institution_id
         WHERE e.challenge_id = ? AND e.status = 'active'
           AND (
             NOT EXISTS (SELECT 1 FROM connect_blocks b WHERE b.blocker_id = ? AND b.blocked_id = e.user_id)
             AND NOT EXISTS (SELECT 1 FROM connect_blocks b2 WHERE b2.blocker_id = e.user_id AND b2.blocked_id = ?)
           )
         ORDER BY e.is_featured DESC, vote_count DESC, e.irac_score DESC, e.created_at ASC
         LIMIT 50`,
        [viewerId, challengeId, viewerId, viewerId],
      );
      return {
        ...challenge,
        entries: entries.map((e) => ({
          id: e.id,
          challengeId: e.challenge_id,
          authorHandle: e.author_handle ?? "student",
          authorInstitution: e.author_institution ?? null,
          answerText: e.answer_text,
          iracScore: Number(e.irac_score),
          iracOutOf: Number(e.irac_out_of),
          iracBand: e.irac_band,
          isFeatured: Boolean(e.is_featured),
          voteCount: Number(e.vote_count ?? 0),
          myVote: Boolean(e.my_vote),
          createdAt: toIso(e.created_at),
        })),
      };
    },

    /** @param {{ id: string, challengeId: string, userId: string, answerText: string, iracScore: number, iracOutOf: number, iracBand: string, iracReview: Record<string, unknown> }} input */
    async upsertChallengeEntry(input) {
      await pool.execute(
        `INSERT INTO connect_challenge_entries
          (id, challenge_id, user_id, answer_text, irac_score, irac_out_of, irac_band, irac_review_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           answer_text = VALUES(answer_text),
           irac_score = VALUES(irac_score),
           irac_out_of = VALUES(irac_out_of),
           irac_band = VALUES(irac_band),
           irac_review_json = VALUES(irac_review_json)`,
        [
          input.id,
          input.challengeId,
          input.userId,
          input.answerText,
          input.iracScore,
          input.iracOutOf,
          input.iracBand,
          JSON.stringify(input.iracReview),
        ],
      );
      const detail = await this.getChallengeDetail(input.challengeId, input.userId);
      return detail?.myEntry ?? null;
    },

    /** @param {string} entryId */
    async findChallengeEntryById(entryId) {
      const [rows] = await pool.execute(
        `SELECT e.*, c.unit_id
         FROM connect_challenge_entries e
         JOIN connect_challenges c ON c.id = e.challenge_id
         WHERE e.id = ? AND e.status = 'active'
         LIMIT 1`,
        [entryId],
      );
      return rows[0] ?? null;
    },

    /** @param {string} entryId @param {string} voterId */
    async toggleChallengeVote(entryId, voterId) {
      const [existing] = await pool.execute(
        `SELECT 1 FROM connect_challenge_votes WHERE entry_id = ? AND voter_id = ? LIMIT 1`,
        [entryId, voterId],
      );
      let voted;
      if (existing.length) {
        await pool.execute(
          `DELETE FROM connect_challenge_votes WHERE entry_id = ? AND voter_id = ?`,
          [entryId, voterId],
        );
        voted = false;
      } else {
        await pool.execute(
          `INSERT IGNORE INTO connect_challenge_votes (entry_id, voter_id) VALUES (?, ?)`,
          [entryId, voterId],
        );
        voted = true;
      }
      const [cnt] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM connect_challenge_votes WHERE entry_id = ?`,
        [entryId],
      );
      return { voted, voteCount: Number(cnt[0]?.cnt ?? 0) };
    },

    // ---- Peer IRAC Review (M4) -----------------------------------------------------------

    /** @param {string} viewerId */
    async listPeerReviews(viewerId) {
      const [rows] = await pool.execute(
        `SELECT pr.*,
                a.handle AS author_handle,
                rv.handle AS reviewer_handle
         FROM connect_peer_reviews pr
         LEFT JOIN connect_profiles a ON a.user_id = pr.author_id
         LEFT JOIN connect_profiles rv ON rv.user_id = pr.reviewer_id
         WHERE (
           pr.author_id = ?
           OR pr.reviewer_id = ?
           OR (
             pr.status = 'open'
             AND NOT EXISTS (SELECT 1 FROM connect_blocks b WHERE b.blocker_id = ? AND b.blocked_id = pr.author_id)
             AND NOT EXISTS (SELECT 1 FROM connect_blocks b2 WHERE b2.blocker_id = pr.author_id AND b2.blocked_id = ?)
           )
         )
         ORDER BY pr.created_at DESC
         LIMIT 50`,
        [viewerId, viewerId, viewerId, viewerId],
      );
      return rows.map((r) => {
        let aiReview = null;
        if (r.ai_review_json) {
          try {
            aiReview =
              typeof r.ai_review_json === "string"
                ? JSON.parse(r.ai_review_json)
                : r.ai_review_json;
          } catch {
            aiReview = null;
          }
        }
        return {
          id: r.id,
          unitId: r.unit_id,
          paperId: r.paper_id ?? null,
          questionText: r.question_text,
          answerText: r.answer_text,
          authorHandle: r.author_handle ?? "student",
          reviewerHandle: r.reviewer_handle ?? null,
          peerFeedback: r.peer_feedback ?? null,
          peerScore:
            r.peer_score !== null && r.peer_score !== undefined ? Number(r.peer_score) : null,
          aiReview,
          status: r.status,
          isMine: r.author_id === viewerId,
          isMyClaim: r.reviewer_id === viewerId,
          createdAt: toIso(r.created_at),
          reviewedAt: toIso(r.reviewed_at),
        };
      });
    },

    /** @param {string} id */
    async findPeerReviewById(id) {
      const [rows] = await pool.execute(`SELECT * FROM connect_peer_reviews WHERE id = ? LIMIT 1`, [
        id,
      ]);
      return rows[0] ?? null;
    },

    /** @param {{ id: string, unitId: string, paperId?: string | null, questionText: string, authorId: string, answerText: string }} input */
    async createPeerReview(input) {
      await pool.execute(
        `INSERT INTO connect_peer_reviews (id, unit_id, paper_id, question_text, author_id, answer_text, status)
         VALUES (?, ?, ?, ?, ?, ?, 'open')`,
        [
          input.id,
          input.unitId,
          input.paperId ?? null,
          input.questionText,
          input.authorId,
          input.answerText,
        ],
      );
      const list = await this.listPeerReviews(input.authorId);
      return list.find((x) => x.id === input.id) ?? null;
    },

    /** @param {string} id @param {string} reviewerId */
    async claimPeerReview(id, reviewerId) {
      const [res] = await pool.execute(
        `UPDATE connect_peer_reviews
         SET status = 'claimed', reviewer_id = ?, claimed_at = NOW(3)
         WHERE id = ? AND status = 'open' AND author_id <> ?`,
        [reviewerId, id, reviewerId],
      );
      return Number(res.affectedRows ?? 0) > 0;
    },

    /** @param {{ id: string, reviewerId: string, peerFeedback: string, peerScore: number, aiReview: Record<string, unknown> }} input */
    async submitPeerReview(input) {
      await pool.execute(
        `UPDATE connect_peer_reviews
         SET status = 'reviewed',
             peer_feedback = ?,
             peer_score = ?,
             ai_review_json = ?,
             reviewed_at = NOW(3)
         WHERE id = ? AND reviewer_id = ? AND status = 'claimed'`,
        [
          input.peerFeedback,
          input.peerScore,
          JSON.stringify(input.aiReview),
          input.id,
          input.reviewerId,
        ],
      );
      const list = await this.listPeerReviews(input.reviewerId);
      return list.find((x) => x.id === input.id) ?? null;
    },

    // ---- Live Moot Matchmaking (M5, Paid: semester_scholar+) ------------------------------

    /** @param {string} userId */
    async getMatchmakingStatus(userId) {
      const [qRows] = await pool.execute(
        `SELECT * FROM connect_moot_queue WHERE user_id = ? LIMIT 1`,
        [userId],
      );
      const q = qRows[0];
      if (!q || q.status === "cancelled") {
        return { state: "idle" };
      }
      if (q.status === "matched" && q.match_id) {
        const [mRows] = await pool.execute(
          `SELECT m.*,
                  ca.handle AS app_handle, ia.name AS app_inst,
                  cr.handle AS resp_handle, ir.name AS resp_inst
           FROM connect_moot_matches m
           LEFT JOIN connect_profiles ca ON ca.user_id = m.appellant_id
           LEFT JOIN institutions ia ON ia.id = ca.institution_id
           LEFT JOIN connect_profiles cr ON cr.user_id = m.respondent_id
           LEFT JOIN institutions ir ON ir.id = cr.institution_id
           WHERE m.id = ? LIMIT 1`,
          [q.match_id],
        );
        const m = mRows[0];
        if (m) {
          const amAppellant = m.appellant_id === userId;
          return {
            state: "matched",
            unitId: m.unit_id,
            preferredSide: q.preferred_side,
            groupId: m.group_id,
            mootId: m.moot_id,
            opponentHandle: amAppellant
              ? (m.resp_handle ?? "opponent")
              : (m.app_handle ?? "opponent"),
            opponentInstitution: amAppellant ? (m.resp_inst ?? null) : (m.app_inst ?? null),
          };
        }
      }
      return {
        state: "waiting",
        unitId: q.unit_id,
        preferredSide: q.preferred_side,
      };
    },

    /** @param {{ userId: string, institutionId: string | null, unitId: string, preferredSide: "appellant" | "respondent" | "any", inviteCode: string, problem: { id: string, title: string, issue: string } }} input */
    async joinMatchmakingQueue(input) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        const [candidates] = await conn.execute(
          `SELECT * FROM connect_moot_queue
           WHERE status = 'waiting' AND unit_id = ? AND user_id <> ?
             AND (institution_id IS NULL OR ? IS NULL OR institution_id <> ?)
           ORDER BY created_at ASC
           FOR UPDATE`,
          [input.unitId, input.userId, input.institutionId, input.institutionId],
        );

        const compatible = candidates.find(
          (c) =>
            input.preferredSide === "any" ||
            c.preferred_side === "any" ||
            c.preferred_side !== input.preferredSide,
        );

        if (compatible) {
          const appellantId =
            input.preferredSide === "appellant" || compatible.preferred_side === "respondent"
              ? input.userId
              : compatible.user_id;
          const respondentId = appellantId === input.userId ? compatible.user_id : input.userId;

          const groupId = randomUUID();
          const mootId = randomUUID();
          const matchId = randomUUID();

          await conn.execute(
            `INSERT INTO study_groups (id, name, unit_id, invite_code, owner_id)
             VALUES (?, ?, ?, ?, ?)`,
            [
              groupId,
              `Cross-Campus Moot · ${input.problem.title.slice(0, 80)}`,
              input.unitId,
              input.inviteCode,
              appellantId,
            ],
          );
          await conn.execute(
            `INSERT INTO study_group_members (group_id, user_id, member_role) VALUES (?, ?, 'owner'), (?, ?, 'member')`,
            [groupId, appellantId, groupId, respondentId],
          );
          await conn.execute(
            `INSERT INTO study_group_moots
              (id, group_id, problem_id, title, issue, seat_appellant, seat_respondent, total_turns, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 4, 'active')`,
            [
              mootId,
              groupId,
              input.problem.id,
              input.problem.title,
              input.problem.issue,
              appellantId,
              respondentId,
            ],
          );
          await conn.execute(
            `INSERT INTO connect_moot_matches (id, unit_id, group_id, moot_id, appellant_id, respondent_id, status)
             VALUES (?, ?, ?, ?, ?, ?, 'active')`,
            [matchId, input.unitId, groupId, mootId, appellantId, respondentId],
          );

          await conn.execute(
            `UPDATE connect_moot_queue SET status = 'matched', match_id = ? WHERE user_id = ?`,
            [matchId, compatible.user_id],
          );
          await conn.execute(
            `INSERT INTO connect_moot_queue (id, user_id, institution_id, unit_id, preferred_side, status, match_id)
             VALUES (?, ?, ?, ?, ?, 'matched', ?)
             ON DUPLICATE KEY UPDATE
               institution_id = VALUES(institution_id),
               unit_id = VALUES(unit_id),
               preferred_side = VALUES(preferred_side),
               status = 'matched',
               match_id = VALUES(match_id)`,
            [
              randomUUID(),
              input.userId,
              input.institutionId,
              input.unitId,
              input.preferredSide,
              matchId,
            ],
          );
        } else {
          await conn.execute(
            `INSERT INTO connect_moot_queue (id, user_id, institution_id, unit_id, preferred_side, status, match_id)
             VALUES (?, ?, ?, ?, ?, 'waiting', NULL)
             ON DUPLICATE KEY UPDATE
               institution_id = VALUES(institution_id),
               unit_id = VALUES(unit_id),
               preferred_side = VALUES(preferred_side),
               status = 'waiting',
               match_id = NULL`,
            [randomUUID(), input.userId, input.institutionId, input.unitId, input.preferredSide],
          );
        }

        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
      return this.getMatchmakingStatus(input.userId);
    },

    /** @param {string} userId */
    async leaveMatchmakingQueue(userId) {
      await pool.execute(
        `UPDATE connect_moot_queue SET status = 'cancelled', match_id = NULL WHERE user_id = ?`,
        [userId],
      );
      return { state: "idle" };
    },

    /** @param {string} mootId @param {"appellant"|"respondent"|"draw"} winner */
    async recordMatchedMootResult(mootId, winner) {
      const [rows] = await pool.execute(
        `SELECT * FROM connect_moot_matches WHERE moot_id = ? LIMIT 1`,
        [mootId],
      );
      const m = rows[0];
      if (!m) return;
      await pool.execute(
        `UPDATE connect_moot_matches SET status = 'completed', completed_at = NOW(3) WHERE id = ?`,
        [m.id],
      );
      const appPts = winner === "appellant" ? 15 : winner === "draw" ? 10 : 8;
      const respPts = winner === "respondent" ? 15 : winner === "draw" ? 10 : 8;
      if (m.appellant_id) {
        await this.grantReputation({
          userId: m.appellant_id,
          unitId: m.unit_id,
          sourceType: "moot",
          sourceRefId: `${mootId}:app`,
          points: appPts,
        });
      }
      if (m.respondent_id) {
        await this.grantReputation({
          userId: m.respondent_id,
          unitId: m.unit_id,
          sourceType: "moot",
          sourceRefId: `${mootId}:resp`,
          points: respPts,
        });
      }
    },

    // ---- Admin Connect Management (M6) ---------------------------------------------------

    async listReports() {
      const [rows] = await pool.execute(
        `SELECT r.*, cp.handle AS reporter_handle
         FROM connect_reports r
         LEFT JOIN connect_profiles cp ON cp.user_id = r.reporter_id
         ORDER BY FIELD(r.status, 'open', 'in_review', 'resolved', 'dismissed'), r.created_at DESC
         LIMIT 100`,
      );
      return rows.map((r) => ({
        id: r.id,
        targetType: r.target_type,
        targetId: r.target_id,
        targetUserId: r.target_user_id ?? null,
        reason: r.reason,
        notes: r.notes ?? "",
        status: r.status,
        reporterHandle: r.reporter_handle ?? null,
        reviewerNote: r.reviewer_note ?? null,
        actionTaken: r.action_taken ?? null,
        createdAt: toIso(r.created_at),
        resolvedAt: toIso(r.resolved_at),
      }));
    },

    /** @param {{ id: string, status: string, reviewerId: string, reviewerNote: string, actionTaken: string }} input */
    async reviewReport(input) {
      const [rows] = await pool.execute(`SELECT * FROM connect_reports WHERE id = ? LIMIT 1`, [
        input.id,
      ]);
      const r = rows[0];
      if (!r) return null;

      const resolvedAt =
        input.status === "resolved" || input.status === "dismissed" ? new Date() : null;
      await pool.execute(
        `UPDATE connect_reports
         SET status = ?, reviewer_id = ?, reviewer_note = ?, action_taken = ?, resolved_at = ?
         WHERE id = ?`,
        [
          input.status,
          input.reviewerId,
          input.reviewerNote,
          input.actionTaken,
          resolvedAt,
          input.id,
        ],
      );

      if (input.actionTaken === "hide_post" && r.target_type === "post") {
        await pool.execute(`UPDATE connect_posts SET status = 'hidden' WHERE id = ?`, [
          r.target_id,
        ]);
      } else if (input.actionTaken === "remove_post" && r.target_type === "post") {
        await pool.execute(`UPDATE connect_posts SET status = 'removed' WHERE id = ?`, [
          r.target_id,
        ]);
      } else if (input.actionTaken === "hide_entry" && r.target_type === "challenge_entry") {
        await pool.execute(`UPDATE connect_challenge_entries SET status = 'hidden' WHERE id = ?`, [
          r.target_id,
        ]);
      } else if (input.actionTaken === "suspend_profile" && r.target_user_id) {
        await pool.execute(`UPDATE connect_profiles SET profile_public = 0 WHERE user_id = ?`, [
          r.target_user_id,
        ]);
      }

      const list = await this.listReports();
      return list.find((x) => x.id === input.id) ?? null;
    },

    /** @param {{ id: string, slug: string, name: string, description: string, roomType: string, unitId?: string | null, institutionId?: string | null, region?: string | null, createdBy: string }} input */
    async createRoom(input) {
      await pool.execute(
        `INSERT INTO connect_rooms (id, slug, name, description, room_type, unit_id, institution_id, region, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.slug,
          input.name,
          input.description ?? "",
          input.roomType,
          input.unitId ?? null,
          input.institutionId ?? null,
          input.region ?? null,
          input.createdBy,
        ],
      );
      return this.findRoomById(input.id);
    },

    /** @param {string} roomId @param {{ name?: string, description?: string, isArchived?: boolean }} patch */
    async updateRoom(roomId, patch) {
      const sets = [];
      const params = [];
      if (patch.name !== undefined) {
        sets.push("name = ?");
        params.push(patch.name);
      }
      if (patch.description !== undefined) {
        sets.push("description = ?");
        params.push(patch.description);
      }
      if (patch.isArchived !== undefined) {
        sets.push("is_archived = ?");
        params.push(patch.isArchived ? 1 : 0);
      }
      if (sets.length) {
        params.push(roomId);
        await pool.execute(`UPDATE connect_rooms SET ${sets.join(", ")} WHERE id = ?`, params);
      }
      return this.findRoomById(roomId);
    },

    /** @param {{ id: string, briefId: string, unitId: string, title: string, prompt: string, startsAt: Date, endsAt: Date, createdBy: string }} input */
    async createChallenge(input) {
      await pool.execute(
        `INSERT INTO connect_challenges (id, brief_id, unit_id, title, prompt, starts_at, ends_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.briefId,
          input.unitId,
          input.title,
          input.prompt,
          input.startsAt,
          input.endsAt,
          input.createdBy,
        ],
      );
      return this.getChallengeDetail(input.id, input.createdBy);
    },

    /** @param {string} id @param {Record<string, any>} patch @param {string} actorId */
    async updateChallenge(id, patch, actorId) {
      const sets = [];
      const params = [];
      if (patch.title !== undefined) {
        sets.push("title = ?");
        params.push(patch.title);
      }
      if (patch.prompt !== undefined) {
        sets.push("prompt = ?");
        params.push(patch.prompt);
      }
      if (patch.startsAt !== undefined) {
        sets.push("starts_at = ?");
        params.push(new Date(patch.startsAt));
      }
      if (patch.endsAt !== undefined) {
        sets.push("ends_at = ?");
        params.push(new Date(patch.endsAt));
      }
      if (patch.cancelled !== undefined) {
        sets.push("cancelled = ?");
        params.push(patch.cancelled ? 1 : 0);
      }
      if (sets.length) {
        params.push(id);
        await pool.execute(`UPDATE connect_challenges SET ${sets.join(", ")} WHERE id = ?`, params);
      }
      if (patch.featuredEntryId) {
        await pool.execute(
          `UPDATE connect_challenge_entries SET is_featured = IF(id = ?, 1, 0) WHERE challenge_id = ?`,
          [patch.featuredEntryId, id],
        );
      }
      return this.getChallengeDetail(id, actorId);
    },

    /** @param {string} userId @param {boolean} isModerator */
    async setModerator(userId, isModerator) {
      await pool.execute(`UPDATE connect_profiles SET is_moderator = ? WHERE user_id = ?`, [
        isModerator ? 1 : 0,
        userId,
      ]);
      return this.findProfileByUserId(userId);
    },
  };
}
