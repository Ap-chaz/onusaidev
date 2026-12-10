import "dotenv/config";

import { createPool } from "../../src/config/database.js";
import { loadEnv } from "../../src/config/env.js";

/**
 * Development seed for Phase 5C Lecturer Portal (classes, privacy-gated students,
 * assignments, exams, marking submissions, class materials, and announcements).
 * Idempotent: fixed UUIDs with INSERT IGNORE.
 *
 *   npm run db:seed:lecturer
 */

const DAY = 86_400_000;
const dt = (offsetDays = 0) => new Date(Date.now() + offsetDays * DAY);

const CLASS_1 = "44444444-4444-4444-8444-444444444401";
const CLASS_2 = "44444444-4444-4444-8444-444444444402";

const NAMES = [
  "Achieng Otieno",
  "Brian Kiptoo",
  "Cynthia Wanjiru",
  "David Mutua",
  "Esther Njeri",
  "Faith Chebet",
  "Gideon Omondi",
  "Halima Hassan",
  "Ian Kamau",
  "Joy Akinyi",
  "Kevin Mwangi",
  "Lilian Naliaka",
  "Moses Wekesa",
  "Naomi Cherono",
  "Oscar Odhiambo",
  "Purity Mumbi",
];

async function main() {
  const config = loadEnv();
  const pool = createPool(config, { connectionLimit: 1 });

  try {
    await pool.execute(
      `INSERT IGNORE INTO lecturer_classes (id, owner_id, name, unit_id, institution, join_code, archived, created_at)
       VALUES (?, NULL, 'LLB 3 Contract (UoN)', 'contract', 'University of Nairobi', 'CNTR-4821', 0, ?),
              (?, NULL, 'KSL ATP Civil Litigation', 'civil-litigation', 'Kenya School of Law', 'CVLT-7305', 0, ?)`,
      [CLASS_1, dt(-60), CLASS_2, dt(-45)],
    );

    for (let i = 0; i < 16; i += 1) {
      const name = NAMES[i % NAMES.length];
      const shares = i % 5 !== 0;
      const label = shares ? name : `Student ${String(i + 1).padStart(2, "0")}`;
      const email = shares ? `${name.split(" ")[0].toLowerCase()}@student.onus.ac.ke` : null;
      await pool.execute(
        `INSERT IGNORE INTO lecturer_class_students
          (id, class_id, label, email, shares_data, status, mastery_pct, last_active_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        [`c1-s${i + 1}`, CLASS_1, label, email, shares ? 1 : 0, 42 + ((i * 11) % 50), dt(-(i % 7))],
      );
    }

    for (let i = 0; i < 10; i += 1) {
      const name = NAMES[(i + 5) % NAMES.length];
      const shares = i % 5 !== 0;
      const label = shares ? name : `Student ${String(i + 1).padStart(2, "0")}`;
      const email = shares ? `${name.split(" ")[0].toLowerCase()}@ksl.onus.ac.ke` : null;
      await pool.execute(
        `INSERT IGNORE INTO lecturer_class_students
          (id, class_id, label, email, shares_data, status, mastery_pct, last_active_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        [`c2-s${i + 1}`, CLASS_2, label, email, shares ? 1 : 0, 46 + ((i * 13) % 45), dt(-(i % 6))],
      );
    }

    await pool.execute(
      `INSERT IGNORE INTO lecturer_assignments
        (id, class_id, title, instructions, unit_id, case_ids_json, statutes_json, reading_list_json, past_paper_id, due_at, release_at, late_policy, status, started_count, completed_count, created_at)
       VALUES
        ('55555555-5555-4555-8555-555555555501', ?, 'Week 6: Consideration and privity', 'Read both cases, then answer the past question in IRAC form. Cite section numbers.', 'contract', '["dunlop","carlill"]', '["Law of Contract Act (Cap. 23), s. 3"]', '["Chitty on Contracts, ch. 4"]', 'p1', ?, ?, 'penalty10', 'published', 12, 7, ?),
        ('55555555-5555-4555-8555-555555555502', ?, 'Injunction drafting clinic', 'Draft an application for an interlocutory injunction using the Giella v Cassman Brown test.', 'civil-litigation', '["giella","mrao"]', '["Civil Procedure Rules, Order 40"]', '[]', 'p2', ?, ?, 'closed', 'published', 6, 2, ?),
        ('55555555-5555-4555-8555-555555555503', ?, 'Week 8: Vitiating factors (draft)', '', 'contract', '[]', '[]', '[]', NULL, ?, ?, 'closed', 'draft', 0, 0, ?)`,
      [
        CLASS_1,
        dt(5),
        dt(-2),
        dt(-2),
        CLASS_2,
        dt(9),
        dt(-1),
        dt(-1),
        CLASS_1,
        dt(14),
        dt(10),
        dt(0),
      ],
    );

    await pool.execute(
      `INSERT IGNORE INTO lecturer_exams
        (id, class_id, title, duration_mins, paper_ids_json, custom_questions_json, total_marks, status, released_at, scores_json)
       VALUES
        ('66666666-6666-4666-8666-666666666601', ?, 'Contract mid-semester CAT', 90, '["p1","p6"]', '[{"id":"x1","text":"Distinguish a gratuitous promise from a contract supported by consideration.","marks":10}]', 50, 'released', ?, '[28,31,35,38,40,41,42,44,45,33,37,40]'),
        ('66666666-6666-4666-8666-666666666602', ?, 'Civil litigation clinic paper', 120, '["p2","p8"]', '[]', 45, 'draft', NULL, '[]')`,
      [CLASS_1, dt(-8), CLASS_2],
    );

    await pool.execute(
      `INSERT IGNORE INTO lecturer_submissions
        (id, class_id, student_label, kind, prompt, answer_text, ai_mark, max_mark, ai_comment, submitted_at, lecturer_mark, lecturer_comment, marked_at)
       VALUES
        ('77777777-7777-4777-8777-777777777701', ?, 'Achieng Otieno', 'irac', 'Past consideration and a promise to pay', 'Issue: whether a later promise to pay is enforceable. Rule: past consideration is no consideration (Roscorla v Thomas). Application: the repairs were complete before the promise. Conclusion: not enforceable.', 14, 20, 'Clear issue and rule. Missing the Lampleigh v Brathwait exception.', ?, NULL, NULL, NULL),
        ('77777777-7777-4777-8777-777777777702', ?, 'Student 06', 'irac', 'Benefit to a third party', 'The third party can sue because the contract was for her benefit. Dunlop v Selfridge says so.', 8, 20, 'Misstates Dunlop: it supports the privity rule, not an exception.', ?, NULL, NULL, NULL),
        ('77777777-7777-4777-8777-777777777703', ?, 'Brian Kiptoo', 'moot', 'Moot: Carlill-style advertisement for a Nairobi retailer', 'May it please the court. The advertisement was a unilateral offer accepted by performance...', 31, 40, 'Strong structure and authorities. Rebuttal was brief.', ?, NULL, NULL, NULL),
        ('77777777-7777-4777-8777-777777777704', ?, 'Student 01', 'irac', 'Pleading a constitutional petition', 'Petition must be pleaded with precision (Anarita Karimi Njeru). State the article and the manner of infringement.', 17, 20, 'Accurate rule and application.', ?, 18, 'Good. Add the remedy sought.', ?)`,
      [CLASS_1, dt(-1), CLASS_1, dt(-1), CLASS_1, dt(-2), CLASS_2, dt(-4), dt(-3)],
    );

    await pool.execute(
      `INSERT IGNORE INTO lecturer_materials (id, class_id, title, status, uploaded_at)
       VALUES ('88888888-8888-4888-8888-888888888801', ?, 'Week 5 lecture notes: Privity.pdf', 'uploaded', ?)`,
      [CLASS_1, dt(-6)],
    );

    await pool.execute(
      `INSERT IGNORE INTO lecturer_announcements (id, class_id, title, body, pinned, created_at)
       VALUES ('99999999-9999-4999-8999-999999999901', ?, 'CAT moved to Friday', 'The contract CAT is now on Friday 9am, Room LT4. Revise consideration and privity.', 1, ?)`,
      [CLASS_1, dt(-3)],
    );

    console.log("Seeded Lecturer Portal classes, students, assignments, exams, submissions, materials, and announcements.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
