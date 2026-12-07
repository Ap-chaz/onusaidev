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
        Draft notice for the frontend demo. A reviewed privacy policy and terms are required before
        collecting real student data.
      </p>
      {privacy ? (
        <>
          <h2>The current demonstration</h2>
          <p>
            This frontend demo uses simulated profiles, messages, and corpus metadata in temporary
            memory. No real reset email is sent. Refreshing the page resets demo state. Do not enter
            confidential case facts or sensitive personal information.
          </p>
          <h2>Kenya Data Protection Act 2019</h2>
          <p>
            A live service must identify its data controller, purpose and lawful basis for
            processing, retention periods, student rights, safeguards, and a contact for privacy
            requests. These details have not yet been supplied or reviewed.
          </p>
          <h2>Your connected service</h2>
          <p>
            When an external service is connected, it will handle authentication and stored
            information. Its reviewed privacy notice must explain how profile details, study
            queries, flagged answers, and documents are processed.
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
            Verification labels in this demo illustrate the intended interface, not live
            verification. Case summaries are illustrative, and some links open an official-source
            search. Confirm the current law, judgment, and paragraph before relying on any
            statement.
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
