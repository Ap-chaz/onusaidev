import { Link } from "@tanstack/react-router";
import { Mark, Disclaimer } from "./common";
export function LegalNotice({ privacy }: { privacy: boolean }) {
  return (
    <div className="legal-page">
      <Link to="/" className="brand">
        <Mark />
        Onus AI
      </Link>
      <span className="eyebrow">A THOUGHTFUL START</span>
      <h1>{privacy ? "Privacy & Data Notice" : "Terms — Study Aid Only"}</h1>
      <p className="form-notice">
        Study-aid notice for Onus AI. Confirm your institution&apos;s academic integrity policy and
        applicable data-protection disclosures for your deployment.
      </p>
      {privacy ? (
        <>
          <h2>How your data is handled</h2>
          <p>
            Onus AI stores your account profile, saved library items, notes, flashcards, study
            queries, and audit records on the connected backend service. Do not enter confidential
            client facts or sensitive personal data into tutor prompts.
          </p>
          <h2>Kenya Data Protection Act 2019</h2>
          <p>
            You can export your stored data or permanently delete your account from Settings. Ensure
            your organisation&apos;s published privacy policy identifies the data controller, lawful
            basis, retention periods, and privacy contact before public launch.
          </p>
        </>
      ) : (
        <>
          <h2>For learning, not legal advice</h2>
          <p>
            Onus AI is a study aid for Kenyan LLB and KSL students. It is not a lawyer, does not
            provide legal advice, and is not a substitute for lectures, independent research, or
            reading original authorities.
          </p>
          <h2>Academic integrity</h2>
          <p>
            Use explanations to develop your own understanding. Follow your institution’s assessment
            rules and do not submit a generated response as your independent work.
          </p>
          <h2>Sources and limitations</h2>
          <p>
            Source verification labels reflect the indexed legal corpus. Case summaries are study
            aids, and some links open an official-source search. Confirm the current law, judgment,
            and paragraph before relying on any statement.
          </p>
        </>
      )}
      <Link className="ghost" to="/app" search={{ q: "" }}>
        Return to Tutor
      </Link>
      <Disclaimer />
    </div>
  );
}
