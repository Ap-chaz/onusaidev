import type {
  CaseBrief,
  CitationGraphNode,
  GraphRelation,
  LegalUnit,
  PastPaperQuestion,
  SourceCitation,
  SyllabusTopic,
  TreatmentStatus,
} from "@/types/api";

// Demo corpus: every excerpt below is a short DEMO SUMMARY written for this prototype, not a
// verbatim judgment or statute extract (statutory text excepted where noted). Read the originals.
export const checked = "2026-11-24";
const KL = "https://new.kenyalaw.org";
const search = (q: string) => `${KL}/search/?q=${encodeURIComponent(q)}`;
const PIN = "Demo summary — paragraph pinpoints not included";
type SrcInput = Omit<SourceCitation, "index" | "lastCheckedAt" | "verified"> &
  Partial<Pick<SourceCitation, "lastCheckedAt">>;
function s(o: SrcInput): SourceCitation {
  return { index: 0, verified: true, lastCheckedAt: checked, ...o };
}

export const sources: SourceCitation[] = [
  s({
    id: "art50",
    title: "Constitution of Kenya, 2010",
    shortLabel: "Art. 50(1)",
    unitId: "constitutional",
    type: "constitution",
    citation: "Article 50(1)",
    year: 2010,
    paragraphRef: "Art. 50(1)",
    excerpt:
      "Every person has the right to have any dispute that can be resolved by the application of law decided in a fair and public hearing before a court or, if appropriate, another independent and impartial tribunal or body.",
    sourceUrl: `${KL}/akn/ke/act/2010/constitution/eng@2010-09-03`,
    treatmentStatus: "good_law",
    principle: "Article 50(1): fair and public hearing before an independent, impartial body",
    ratio:
      "Disputes capable of legal resolution must be decided by an independent and impartial court or tribunal after a fair, public hearing.",
    section: "Constitution, Art. 50(1)",
  }),
  s({
    id: "art50-2",
    title: "Constitution of Kenya, 2010",
    shortLabel: "Art. 50(2)",
    unitId: "constitutional",
    type: "constitution",
    citation: "Article 50(2)",
    year: 2010,
    paragraphRef: "Art. 50(2)(a)–(q) — demo summary",
    excerpt:
      "Demo summary: every accused person has the right to a fair trial, including the right to be presumed innocent until the contrary is proved, to be informed of the charge, to adequate time and facilities to prepare a defence, and to have the conviction reviewed by a higher court.",
    sourceUrl: `${KL}/akn/ke/act/2010/constitution/eng@2010-09-03`,
    treatmentStatus: "good_law",
    principle: "Article 50(2): the accused's fair-trial rights (presumption of innocence and more)",
    ratio:
      "An accused person is presumed innocent until the contrary is proved and enjoys the further fair-trial guarantees listed in Article 50(2).",
    section: "Constitution, Art. 50(2)",
  }),
  s({
    id: "art47",
    title: "Constitution of Kenya, 2010",
    shortLabel: "Art. 47",
    unitId: "constitutional",
    type: "constitution",
    citation: "Article 47",
    year: 2010,
    paragraphRef: "Art. 47(1) — demo summary",
    excerpt:
      "Demo summary: every person has the right to administrative action that is expeditious, efficient, lawful, reasonable and procedurally fair, and written reasons where a right or fundamental freedom is affected.",
    sourceUrl: `${KL}/akn/ke/act/2010/constitution/eng@2010-09-03`,
    treatmentStatus: "good_law",
    principle: "Article 47: fair administrative action",
    ratio:
      "Administrative decisions must be lawful, reasonable and procedurally fair; reasons are owed where rights are affected.",
    section: "Constitution, Art. 47",
  }),
  s({
    id: "art174",
    title: "Constitution of Kenya, 2010",
    shortLabel: "Art. 174",
    unitId: "constitutional",
    type: "constitution",
    citation: "Article 174",
    year: 2010,
    paragraphRef: "Art. 174 — demo summary",
    excerpt:
      "Demo summary: the objects of devolution include promoting democratic and accountable exercise of power, self-governance, social and economic development, and the equitable sharing of national and local resources.",
    sourceUrl: `${KL}/akn/ke/act/2010/constitution/eng@2010-09-03`,
    treatmentStatus: "good_law",
    principle: "Article 174: objects of devolution",
    ratio:
      "Devolution exists to bring power closer to the people, support self-governance and share resources equitably.",
    section: "Constitution, Art. 174",
  }),
  s({
    id: "art186",
    title: "Constitution of Kenya, 2010",
    shortLabel: "Art. 186 / 4th Sch.",
    unitId: "constitutional",
    type: "constitution",
    citation: "Article 186 and Fourth Schedule",
    year: 2010,
    paragraphRef: "Art. 186(1) — demo summary",
    excerpt:
      "Demo summary: the functions and powers of the national government and the county governments are distributed as set out in the Fourth Schedule.",
    sourceUrl: `${KL}/akn/ke/act/2010/constitution/eng@2010-09-03`,
    treatmentStatus: "good_law",
    principle: "Article 186 and the Fourth Schedule: who does what",
    ratio:
      "Whether a function belongs to the national or a county government is answered by the Fourth Schedule.",
    section: "Constitution, Art. 186; Fourth Schedule",
  }),
  s({
    id: "cap23",
    title: "Law of Contract Act",
    shortLabel: "Cap. 23 s.2(1)",
    unitId: "contract",
    type: "statute",
    citation: "Cap. 23, s. 2(1)",
    court: "Parliament of Kenya",
    year: 1961,
    paragraphRef: "Section 2(1)",
    excerpt:
      "Save as may be provided by any written law for the time being in force, the common law of England relating to contract, as modified by the doctrines of equity, by the Acts of Parliament of the United Kingdom applicable by virtue of subsection (2) of this section and by the Acts of Parliament of the United Kingdom specified in the Schedule to this Act, to the extent and subject to the modifications mentioned in the said Schedule, shall extend and apply to Kenya.",
    sourceUrl: `${KL}/akn/ke/act/1961/43`,
    treatmentStatus: "good_law",
    principle: "Section 2(1): English common law of contract applies in Kenya",
    ratio:
      "Kenyan contract law is built on received English common law and equity, subject to Kenyan written law.",
    section: "Law of Contract Act, Cap. 23, s. 2(1)",
  }),
  s({
    id: "cap23-s3-3",
    title: "Law of Contract Act",
    shortLabel: "Cap. 23 s.3(3)",
    unitId: "contract",
    type: "statute",
    citation: "Cap. 23, s. 3(3)",
    court: "Parliament of Kenya",
    year: 1961,
    paragraphRef: "Section 3(3) — demo summary",
    excerpt:
      "Demo summary: no suit may be brought on a contract for the disposition of an interest in land unless the contract is in writing, signed by all the parties, and each signature is attested by a witness present at signing.",
    sourceUrl: `${KL}/akn/ke/act/1961/43`,
    treatmentStatus: "good_law",
    principle: "Section 3(3): formalities for contracts disposing of an interest in land",
    ratio:
      "A contract for the disposition of an interest in land is not enforceable by suit unless it is written, signed by all parties and the signatures are attested.",
    section: "Law of Contract Act, Cap. 23, s. 3(3)",
  }),
  s({
    id: "currie-misa",
    title: "Currie v Misa",
    shortLabel: "Currie v Misa",
    unitId: "contract",
    type: "case",
    citation: "(1875) LR 10 Ex 153",
    court: "Exchequer Chamber (England)",
    year: 1875,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: consideration is a benefit to the promisor or a detriment, loss or responsibility undertaken by the promisee, given in exchange for the promise.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Consideration: a benefit to one side or a detriment to the other",
    ratio:
      "A promise is supported by consideration where the promisee gives a benefit to the promisor or suffers a detriment at the promisor's request. English authority received into Kenyan law.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "roscorla",
    title: "Roscorla v Thomas",
    shortLabel: "Roscorla v Thomas",
    unitId: "contract",
    type: "case",
    citation: "(1842) 3 QB 234",
    court: "Queen's Bench (England)",
    year: 1842,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a promise made after a sale was complete, about something already done, was unsupported by fresh consideration — past consideration is no consideration.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Past consideration is not good consideration",
    ratio:
      "An act already completed before the promise was made cannot support that promise. English authority, persuasive in Kenya.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "pipeplastic",
    title: "National Bank of Kenya Ltd v Pipeplastic Samkolit (K) Ltd",
    shortLabel: "Pipeplastic, 2001",
    unitId: "contract",
    type: "case",
    citation: "[2001] eKLR",
    court: "Court of Appeal",
    year: 2001,
    paragraphRef: "Demo summary — not a verbatim judgment excerpt",
    excerpt:
      "A court cannot rewrite a contract for the parties. The parties are bound by its terms unless coercion, fraud or undue influence is pleaded and proved.",
    sourceUrl: search("National Bank Pipeplastic"),
    principle: "Courts enforce the bargain; they do not rewrite it",
    ratio:
      "Freedom of contract requires courts to enforce the bargain made, absent coercion, fraud or undue influence.",
    section: "Law of Contract Act, Cap. 23",
  }),
  s({
    id: "carlill",
    title: "Carlill v Carbolic Smoke Ball Co",
    shortLabel: "Carlill, 1893",
    unitId: "contract",
    type: "case",
    citation: "[1893] 1 QB 256",
    court: "Court of Appeal (England)",
    year: 1893,
    paragraphRef: "Demo summary — not a verbatim judgment excerpt",
    excerpt:
      "The advertisement was a binding unilateral offer, accepted by performing its conditions.",
    sourceUrl: "https://www.bailii.org/ew/cases/EWCA/Civ/1892/1.html",
    principle: "An advertisement can be a unilateral offer accepted by performance",
    ratio:
      "A sufficiently definite promise can be made to the world; performance supplies acceptance and consideration. English authority, not a Kenyan judgment.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "dunlop",
    title: "Dunlop Pneumatic Tyre Co Ltd v Selfridge & Co Ltd",
    shortLabel: "Dunlop v Selfridge",
    unitId: "contract",
    type: "case",
    citation: "[1915] AC 847",
    court: "House of Lords (England)",
    year: 1915,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: only a party to a contract can sue on it, and consideration must move from the person enforcing the promise.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Privity: only parties can sue on a contract",
    ratio:
      "A stranger to a contract cannot enforce it, and consideration must move from the claimant. English authority received through the Law of Contract Act.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "paoon",
    title: "Pao On v Lau Yiu Long",
    shortLabel: "Pao On",
    unitId: "contract",
    type: "case",
    citation: "[1980] AC 614",
    court: "Privy Council (on appeal from Hong Kong)",
    year: 1980,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: economic duress requires illegitimate pressure that left the victim no practical alternative, assessed with factors such as protest, independent advice and prompt avoidance.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Economic duress: illegitimate pressure and no practical alternative",
    ratio:
      "Pressure vitiates consent only if it is illegitimate and leaves no realistic alternative; courts look at protest, advice and delay.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "barton",
    title: "Barton v Armstrong",
    shortLabel: "Barton v Armstrong",
    unitId: "contract",
    type: "case",
    citation: "[1976] AC 104",
    court: "Privy Council (on appeal from New South Wales)",
    year: 1976,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a contract procured by threats can be avoided if the threats were a reason for entering it, even if not the only reason.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Duress to the person: threats need only be a reason, not the sole reason",
    ratio:
      "Where threats contributed to a party entering the contract, the contract may be avoided.",
    section: "Law of Contract Act, Cap. 23, s. 2(1) (reception)",
  }),
  s({
    id: "giella",
    title: "Giella v Cassman Brown & Co Ltd",
    shortLabel: "Giella, 1973",
    unitId: "civil-litigation",
    type: "case",
    citation: "[1973] EA 358",
    court: "Court of Appeal for East Africa",
    year: 1973,
    paragraphRef: "Demo summary — not a verbatim judgment excerpt",
    excerpt:
      "The applicant must establish a prima facie case with a probability of success, show irreparable injury, and, if the court is in doubt, the balance of convenience is considered.",
    sourceUrl: search("Giella Cassman Brown"),
    principle: "Interlocutory injunction: prima facie case, irreparable injury, balance of convenience",
    ratio:
      "Interim relief balances the merits and the risk of injury pending final determination.",
    section: "Civil Procedure Rules, 2010, Order 40",
  }),
  s({
    id: "mrao",
    title: "Mrao Ltd v First American Bank of Kenya Ltd & 2 others",
    shortLabel: "Mrao, 2003",
    unitId: "civil-litigation",
    type: "case",
    citation: "[2003] eKLR",
    court: "Court of Appeal",
    year: 2003,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a prima facie case is one where, on the material before the court, a right appears to have been infringed so that the other side is called upon to explain or rebut.",
    sourceUrl: search("Mrao v First American Bank"),
    principle: "What a 'prima facie case' means for an injunction",
    ratio:
      "A prima facie case is more than an arguable case: the material must show an apparent infringement of a right calling for an explanation.",
    section: "Civil Procedure Rules, 2010, Order 40",
  }),
  s({
    id: "cpr-o40",
    title: "Civil Procedure Rules, 2010",
    shortLabel: "CPR Order 40",
    unitId: "civil-litigation",
    type: "statute",
    citation: "Order 40 rule 1",
    court: "Rules Committee (subsidiary legislation)",
    year: 2010,
    paragraphRef: "Order 40 r. 1 — demo summary",
    excerpt:
      "Demo summary: the court may grant a temporary injunction where property in dispute is in danger of being wasted, damaged or alienated, or a defendant threatens to dispose of property to defeat creditors.",
    sourceUrl: search("Civil Procedure Rules Order 40 temporary injunctions"),
    treatmentStatus: "good_law",
    principle: "Order 40: temporary injunctions",
    ratio:
      "Order 40 gives the procedural basis for temporary injunctions; the Giella principles guide how the discretion is exercised.",
    section: "Civil Procedure Rules, 2010, Order 40 r. 1",
  }),
  s({
    id: "muruatetu",
    title: "Francis Karioko Muruatetu & another v Republic",
    shortLabel: "Muruatetu, 2017",
    unitId: "constitutional",
    type: "case",
    citation: "[2017] eKLR",
    court: "Supreme Court",
    year: 2017,
    paragraphRef: "Demo summary — not a verbatim judgment excerpt",
    excerpt:
      "The mandatory nature of the death sentence for murder was declared unconstitutional; the death penalty itself was not abolished.",
    sourceUrl: search("Muruatetu 2017"),
    treatmentStatus: "distinguished",
    treatmentNote:
      "Narrowed by the Supreme Court's 2021 directions, which confine the decision to murder sentences.",
    principle: "Mandatory death sentence for murder is unconstitutional",
    ratio:
      "A mandatory sentence removes the court's discretion to weigh mitigation and undermines fair-trial rights. The 2021 directions confined this to murder sentences.",
    section: "Penal Code, s. 204; Constitution, Art. 50",
  }),
  s({
    id: "muruatetu-2021",
    title: "Muruatetu directions (Muruatetu II)",
    shortLabel: "Muruatetu, 2021",
    unitId: "constitutional",
    type: "case",
    citation: "[2021] KESC 31 (KLR)",
    court: "Supreme Court",
    year: 2021,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: the Supreme Court clarified that the 2017 decision applies to the mandatory death sentence for murder and not to other offences carrying mandatory sentences.",
    sourceUrl: search("Muruatetu directions 2021 Supreme Court"),
    principle: "2021 directions: Muruatetu is confined to murder sentencing",
    ratio:
      "The 2017 decision does not automatically extend to other offences with mandatory or minimum sentences.",
    section: "Penal Code, s. 204",
  }),
  s({
    id: "penal204",
    title: "Penal Code",
    shortLabel: "Penal Code s.204",
    unitId: "criminal",
    type: "statute",
    citation: "Cap. 63, s. 204",
    court: "Parliament of Kenya",
    year: 1930,
    paragraphRef: "Section 204 — demo summary",
    excerpt: "Demo summary: section 204 prescribes the death sentence for a person convicted of murder.",
    sourceUrl: search("Penal Code section 204"),
    treatmentStatus: "good_law",
    treatmentNote: "Its mandatory effect was struck down in Muruatetu [2017].",
    principle: "Section 204: penalty for murder",
    ratio:
      "Section 204 provides the sentence for murder; its mandatory operation is no longer applied after Muruatetu.",
    section: "Penal Code, Cap. 63, s. 204",
  }),
  s({
    id: "penal203",
    title: "Penal Code",
    shortLabel: "Penal Code ss.203, 206",
    unitId: "criminal",
    type: "statute",
    citation: "Cap. 63, ss. 203 and 206",
    court: "Parliament of Kenya",
    year: 1930,
    paragraphRef: "Sections 203 and 206 — demo summary",
    excerpt:
      "Demo summary: murder is the unlawful causing of death with malice aforethought; section 206 lists the circumstances from which malice aforethought is established, such as intent to kill or cause grievous harm, or knowledge that the act will probably cause death.",
    sourceUrl: search("Penal Code sections 203 206 murder malice aforethought"),
    treatmentStatus: "good_law",
    principle: "Murder: unlawful killing with malice aforethought",
    ratio:
      "Murder needs an unlawful act or omission causing death plus malice aforethought as defined in section 206.",
    section: "Penal Code, Cap. 63, ss. 203, 206",
  }),
  s({
    id: "evidence-s107",
    title: "Evidence Act",
    shortLabel: "Evidence Act s.107",
    unitId: "criminal",
    type: "statute",
    citation: "Cap. 80, s. 107",
    court: "Parliament of Kenya",
    year: 1963,
    paragraphRef: "Section 107(1) — demo summary",
    excerpt:
      "Demo summary: whoever desires the court to give judgment on a legal right or liability that depends on facts they assert must prove that those facts exist.",
    sourceUrl: search("Evidence Act section 107 burden of proof"),
    treatmentStatus: "good_law",
    principle: "Burden of proof lies on the party asserting the fact",
    ratio:
      "The legal burden rests on the person who asserts the facts on which their claim depends; sections 108 and 109 deal with shifting and particular facts.",
    section: "Evidence Act, Cap. 80, s. 107",
  }),
  s({
    id: "donoghue",
    title: "Donoghue v Stevenson",
    shortLabel: "Donoghue, 1932",
    unitId: "torts",
    type: "case",
    citation: "[1932] AC 562",
    court: "House of Lords (England)",
    year: 1932,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a manufacturer owes a duty of care to the ultimate consumer, and Lord Atkin's neighbour principle asks whom you can reasonably foresee being affected by your acts or omissions.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Neighbour principle: duty of care to those you can reasonably foresee",
    ratio:
      "You must take reasonable care to avoid acts or omissions you can reasonably foresee would injure your neighbour. English authority, persuasive in Kenya.",
    section: "Common law of negligence",
  }),
  s({
    id: "caparo",
    title: "Caparo Industries plc v Dickman",
    shortLabel: "Caparo, 1990",
    unitId: "torts",
    type: "case",
    citation: "[1990] 2 AC 605",
    court: "House of Lords (England)",
    year: 1990,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a duty of care in novel situations is assessed through foreseeability of damage, proximity of relationship, and whether imposing a duty is fair, just and reasonable.",
    sourceUrl: "https://www.bailii.org/",
    principle: "Caparo test: foreseeability, proximity, fair-just-reasonable",
    ratio:
      "Courts ask whether harm was foreseeable, whether the parties were proximate, and whether it is fair, just and reasonable to impose a duty. English authority, persuasive in Kenya.",
    section: "Common law of negligence",
  }),
  s({
    id: "anarita",
    title: "Anarita Karimi Njeru v Republic (No 1)",
    shortLabel: "Anarita, 1979",
    unitId: "constitutional",
    type: "case",
    citation: "[1979] KLR 154",
    court: "High Court of Kenya",
    year: 1979,
    paragraphRef: PIN,
    excerpt:
      "Demo summary: a petitioner alleging constitutional infringement must set out with reasonable precision the provisions said to be infringed and the manner of the infringement.",
    sourceUrl: search("Anarita Karimi Njeru v Republic"),
    principle: "Constitutional petitions must be pleaded with reasonable precision",
    ratio:
      "A petition must identify the provisions allegedly infringed and the manner in which they were infringed.",
    section: "Constitution, Art. 22",
  }),
];
export const sourceMap = new Map(sources.map((x) => [x.id, x]));

type BriefInput = Omit<CaseBrief, "treatmentStatus" | "citedAuthorities" | "citedBy"> & {
  treatmentStatus?: TreatmentStatus;
  treatmentNote?: string;
};
function b(o: BriefInput): CaseBrief {
  return { treatmentStatus: "followed", citedAuthorities: [], citedBy: [], ...o };
}
export const briefs: CaseBrief[] = [
  b({
    id: "pipeplastic",
    unitId: "contract",
    caseName: "National Bank of Kenya Ltd v Pipeplastic Samkolit (K) Ltd",
    citation: "[2001] eKLR",
    court: "Court of Appeal",
    year: 2001,
    facts:
      "A dispute arose over a loan agreement and the obligations the parties had agreed to. The lower court intervened in the contractual terms.",
    proceduralHistory: "The bank appealed against the High Court decision.",
    issues: ["May a court rewrite an agreement freely entered into by the parties?"],
    holding:
      "A court cannot rewrite a contract for the parties. The parties are bound by its terms unless coercion, fraud or undue influence is pleaded and proved.",
    ratioDecidendi:
      "Freedom of contract requires courts to enforce the bargain made, rather than substitute a different bargain.",
    statutesAndCasesCited: ["Law of Contract Act, Cap. 23"],
    sourceUrl: search("National Bank Pipeplastic"),
    lastCheckedAt: checked,
  }),
  b({
    id: "carlill",
    unitId: "contract",
    caseName: "Carlill v Carbolic Smoke Ball Co",
    citation: "[1893] 1 QB 256",
    court: "Court of Appeal (England)",
    year: 1893,
    facts:
      "A company advertised a reward for anyone who contracted influenza after using its product as directed. Mrs Carlill did so and claimed the reward.",
    proceduralHistory: "The company appealed after Mrs Carlill succeeded at first instance.",
    issues: ["Can an advertisement be a unilateral offer?", "Can performance amount to acceptance?"],
    holding:
      "The advertisement was a binding unilateral offer, accepted by performing its conditions.",
    ratioDecidendi:
      "A sufficiently definite promise can be made to the world; performance supplies acceptance and consideration. This is an English common-law teaching authority, not a Kenyan judgment.",
    statutesAndCasesCited: ["Law of Contract Act, section 2(1) (Kenyan reception context)"],
    sourceUrl: "https://www.bailii.org/ew/cases/EWCA/Civ/1892/1.html",
    lastCheckedAt: checked,
  }),
  b({
    id: "dunlop",
    unitId: "contract",
    caseName: "Dunlop Pneumatic Tyre Co Ltd v Selfridge & Co Ltd",
    citation: "[1915] AC 847",
    court: "House of Lords (England)",
    year: 1915,
    facts:
      "Dunlop sold tyres to a dealer on terms that the dealer would not resell below list price and would obtain the same undertaking from its own buyers. A retailer, Selfridge, agreed to those terms but then sold below list price, and Dunlop sued it.",
    proceduralHistory: "The case reached the House of Lords on Dunlop's appeal.",
    issues: [
      "Can a person who is not a party to a contract enforce it?",
      "Did consideration move from Dunlop to Selfridge?",
    ],
    holding: "Dunlop could not enforce the undertaking: it was a stranger to the contract and had given no consideration to Selfridge.",
    ratioDecidendi:
      "Only a party to a contract can sue on it, and consideration must move from the person seeking to enforce the promise. English authority, received through section 2(1) of the Law of Contract Act.",
    statutesAndCasesCited: ["Tweddle v Atkinson (1861)", "Law of Contract Act, Cap. 23, s. 2(1)"],
    sourceUrl: "https://www.bailii.org/",
    lastCheckedAt: checked,
  }),
  b({
    id: "paoon",
    unitId: "contract",
    caseName: "Pao On v Lau Yiu Long",
    citation: "[1980] AC 614",
    court: "Privy Council (on appeal from Hong Kong)",
    year: 1980,
    facts:
      "Commercial parties renegotiated part of a share-sale arrangement after one side threatened not to perform. The party who gave way later argued the new arrangement was procured by economic duress.",
    proceduralHistory: "The Privy Council heard the appeal from the Hong Kong Court of Appeal.",
    issues: ["When does commercial pressure amount to duress that makes a contract voidable?"],
    holding:
      "The pressure was not shown to be illegitimate and the party had alternatives, so the agreement stood.",
    ratioDecidendi:
      "Economic duress needs illegitimate pressure that left the victim no practical alternative; protest, independent advice and prompt avoidance are relevant. English-law authority, not a Kenyan judgment.",
    statutesAndCasesCited: ["Barton v Armstrong [1976] AC 104"],
    sourceUrl: "https://www.bailii.org/",
    lastCheckedAt: checked,
  }),
  b({
    id: "giella",
    unitId: "civil-litigation",
    caseName: "Giella v Cassman Brown & Co Ltd",
    citation: "[1973] EA 358",
    court: "Court of Appeal for East Africa",
    year: 1973,
    facts: "The applicant sought an interlocutory injunction in a dispute involving contractual obligations.",
    proceduralHistory: "The appeal concerned the conditions for granting interim injunctive relief.",
    issues: ["What conditions govern an interlocutory injunction?"],
    holding:
      "The applicant must establish a prima facie case with a probability of success, show irreparable injury, and, if the court is in doubt, the balance of convenience is considered.",
    ratioDecidendi: "Interim relief balances the merits and the risk of injury pending final determination.",
    statutesAndCasesCited: ["Civil Procedure Rules, injunction provisions"],
    sourceUrl: search("Giella Cassman Brown"),
    lastCheckedAt: checked,
  }),
  b({
    id: "mrao",
    unitId: "civil-litigation",
    caseName: "Mrao Ltd v First American Bank of Kenya Ltd & 2 others",
    citation: "[2003] eKLR",
    court: "Court of Appeal",
    year: 2003,
    facts:
      "An applicant sought interlocutory injunctive relief in a commercial dispute with a bank, and the Court of Appeal addressed what amounts to a 'prima facie case'.",
    proceduralHistory: "The matter came to the Court of Appeal from a High Court ruling on interim relief.",
    issues: ["What must an applicant show to establish a prima facie case for an injunction?"],
    holding:
      "A prima facie case is one where the material shows an apparent infringement of a right that calls for an explanation from the other side; a mere arguable case is not enough.",
    ratioDecidendi: "Mrao elaborates the first Giella limb, giving 'prima facie case' a practical meaning.",
    statutesAndCasesCited: ["Giella v Cassman Brown & Co Ltd [1973] EA 358"],
    sourceUrl: search("Mrao v First American Bank"),
    lastCheckedAt: checked,
  }),
  b({
    id: "muruatetu",
    unitId: "constitutional",
    caseName: "Francis Karioko Muruatetu & another v Republic",
    citation: "[2017] eKLR",
    court: "Supreme Court",
    year: 2017,
    facts:
      "The petitioners challenged the mandatory death sentence imposed for murder, arguing that it prevented consideration of their individual circumstances.",
    proceduralHistory:
      "The constitutional challenge reached the Supreme Court after the petitioners' convictions and sentences.",
    issues: [
      "Is a mandatory death sentence for murder consistent with the Constitution?",
      "Must a sentencing court consider mitigation?",
    ],
    holding:
      "The mandatory nature of the death sentence for murder was declared unconstitutional; the death penalty itself was not abolished.",
    ratioDecidendi:
      "A mandatory sentence deprives the court of discretion to consider mitigating circumstances and undermines fair-trial rights. The 2021 directions confined this decision to murder sentences.",
    statutesAndCasesCited: [
      "Constitution of Kenya, Article 50",
      "Penal Code, section 204",
      "Muruatetu directions (2021)",
    ],
    sourceUrl: search("Muruatetu 2017"),
    lastCheckedAt: checked,
    treatmentStatus: "distinguished",
    treatmentNote: "Narrowed by the Supreme Court's 2021 directions (murder sentences only).",
  }),
  b({
    id: "anarita",
    unitId: "constitutional",
    caseName: "Anarita Karimi Njeru v Republic (No 1)",
    citation: "[1979] KLR 154",
    court: "High Court of Kenya",
    year: 1979,
    facts:
      "The applicant alleged infringement of constitutional rights without specifying the provisions said to be infringed or the manner of infringement.",
    proceduralHistory: "The High Court considered how a constitutional application must be framed.",
    issues: ["How precisely must a constitutional violation be pleaded?"],
    holding:
      "A person alleging a constitutional breach must set out with reasonable precision the provisions infringed and the manner of the infringement.",
    ratioDecidendi:
      "Precision in pleading lets the respondent and the court know the case to be met. Later courts, including the Court of Appeal, have applied the principle.",
    statutesAndCasesCited: ["Constitution (Protection of Fundamental Rights and Freedoms procedure)"],
    sourceUrl: search("Anarita Karimi Njeru v Republic"),
    lastCheckedAt: checked,
  }),
  b({
    id: "donoghue",
    unitId: "torts",
    caseName: "Donoghue v Stevenson",
    citation: "[1932] AC 562",
    court: "House of Lords (England)",
    year: 1932,
    facts:
      "A woman drank ginger beer from an opaque bottle bought by a friend and became ill, alleging it contained the remains of a snail. She sued the manufacturer.",
    proceduralHistory: "The case reached the House of Lords on a preliminary question of law.",
    issues: ["Does a manufacturer owe a duty of care to the ultimate consumer in the absence of a contract?"],
    holding: "A manufacturer owes a duty of care to the ultimate consumer of its product.",
    ratioDecidendi:
      "Lord Atkin's neighbour principle: take reasonable care to avoid acts or omissions you can reasonably foresee would injure persons so closely affected that they ought to be in contemplation. English authority, persuasive in Kenyan courts.",
    statutesAndCasesCited: [],
    sourceUrl: "https://www.bailii.org/",
    lastCheckedAt: checked,
  }),
  b({
    id: "caparo",
    unitId: "torts",
    caseName: "Caparo Industries plc v Dickman",
    citation: "[1990] 2 AC 605",
    court: "House of Lords (England)",
    year: 1990,
    facts:
      "Shareholders relied on audited accounts to buy more shares and, after losses, sued the auditors for negligence.",
    proceduralHistory: "The case reached the House of Lords after the Court of Appeal found a duty.",
    issues: ["Did the auditors owe a duty of care to investors who relied on the accounts?"],
    holding: "No duty was owed to individual investors buying shares in reliance on the statutory accounts.",
    ratioDecidendi:
      "A duty of care in new situations depends on foreseeability, proximity, and whether it is fair, just and reasonable to impose it. English authority, persuasive in Kenya.",
    statutesAndCasesCited: ["Donoghue v Stevenson [1932] AC 562"],
    sourceUrl: "https://www.bailii.org/",
    lastCheckedAt: checked,
  }),
];

// ---- Citation graph ---------------------------------------------------------------------------
const extraNodes: CitationGraphNode[] = [
  {
    id: "tweddle",
    label: "Tweddle v Atkinson",
    citation: "(1861) 1 B&S 393",
    kind: "case",
    court: "Queen's Bench (England)",
    year: 1861,
    treatmentStatus: "followed",
    summary: "Early English authority that a stranger to a contract cannot sue on it.",
  },
  {
    id: "mumo",
    label: "Mumo Matemu v Trusted Society of Human Rights Alliance & 5 others",
    citation: "[2013] eKLR",
    kind: "case",
    court: "Court of Appeal",
    year: 2013,
    treatmentStatus: "followed",
    summary: "Court of Appeal decision that applied the reasonable-precision principle for constitutional petitions.",
  },
];
const mapNode = (x: SourceCitation): CitationGraphNode => ({
  id: x.id,
  label: x.title,
  citation: x.citation,
  kind: x.type,
  ...(x.court ? { court: x.court } : {}),
  ...(x.year ? { year: x.year } : {}),
  ...(x.treatmentStatus ? { treatmentStatus: x.treatmentStatus } : {}),
  summary: x.principle ?? x.excerpt,
  ...(briefs.some((br) => br.id === x.id) ? { briefId: x.id } : {}),
});
export const graphNodes: CitationGraphNode[] = [...sources.map(mapNode), ...extraNodes];
// from cites/relies on -> to
export const graphEdges: { from: string; to: string; relation: GraphRelation }[] = [
  { from: "muruatetu", to: "art50-2", relation: "relied_on" },
  { from: "muruatetu", to: "penal204", relation: "relied_on" },
  { from: "muruatetu-2021", to: "muruatetu", relation: "narrowed" },
  { from: "mrao", to: "giella", relation: "followed" },
  { from: "giella", to: "cpr-o40", relation: "relied_on" },
  { from: "dunlop", to: "tweddle", relation: "followed" },
  { from: "paoon", to: "barton", relation: "relied_on" },
  { from: "caparo", to: "donoghue", relation: "followed" },
  { from: "pipeplastic", to: "cap23", relation: "relied_on" },
  { from: "mumo", to: "anarita", relation: "followed" },
  { from: "carlill", to: "cap23", relation: "relied_on" },
];
for (const br of briefs) {
  br.citedAuthorities = graphEdges.filter((e) => e.from === br.id).map((e) => e.to);
  br.citedBy = graphEdges.filter((e) => e.to === br.id).map((e) => e.from);
}

// ---- Units & reading lists --------------------------------------------------------------------
const rd = (id: string) => ({ id, label: sourceMap.get(id)?.shortLabel ?? id });
const topic = (
  id: string,
  unitId: string,
  title: string,
  summary: string,
  readings: string[],
): SyllabusTopic => ({ id, unitId, title, summary, readings: readings.map(rd) });
const unitDefs: Omit<LegalUnit, "documentCount">[] = [
  {
    id: "contract",
    slug: "law-of-contract",
    name: "Law of Contract",
    code: "Cap. 23",
    level: "LLB",
    description:
      "From the first offer to the final obligation. Understand the principles that make a promise enforceable.",
    topics: [
      topic("c-offer", "contract", "Offer and acceptance", "When an agreement is formed.", ["carlill", "cap23"]),
      topic("c-consid", "contract", "Consideration", "What a promisor is entitled to in exchange.", ["currie-misa", "roscorla"]),
      topic("c-privity", "contract", "Privity of contract", "Who may sue on a contract.", ["dunlop", "cap23"]),
      topic("c-duress", "contract", "Duress and undue influence", "Pressure that undermines consent.", ["paoon", "barton", "pipeplastic"]),
      topic("c-land", "contract", "Contracts for land", "Statutory formalities.", ["cap23-s3-3"]),
    ],
  },
  {
    id: "constitutional",
    slug: "constitutional-law",
    name: "Constitutional Law",
    code: "Constitution 2010",
    level: "LLB",
    description:
      "The architecture of our rights. Explore constitutional principles, fair hearing, and the Bill of Rights.",
    topics: [
      topic("k-rights", "constitutional", "Bill of Rights: fair hearing", "Articles 47 and 50.", ["art50", "art50-2", "art47"]),
      topic("k-petition", "constitutional", "Enforcing the Bill of Rights", "How to plead a petition.", ["anarita"]),
      topic("k-sentence", "constitutional", "Rights and sentencing", "Mandatory sentences and fair trial.", ["muruatetu", "muruatetu-2021"]),
      topic("k-devolution", "constitutional", "Devolution", "Objects and the allocation of functions.", ["art174", "art186"]),
    ],
  },
  {
    id: "torts",
    slug: "law-of-torts",
    name: "Law of Torts",
    code: "Common law",
    level: "LLB",
    description: "Civil wrongs and remedies: negligence, duty of care and the limits of liability.",
    topics: [topic("t-neg", "torts", "Negligence and duty of care", "Donoghue to Caparo.", ["donoghue", "caparo"])],
  },
  {
    id: "criminal",
    slug: "criminal-law",
    name: "Criminal Law",
    code: "Cap. 63",
    level: "LLB",
    description: "Offences, defences and proof, built from the Penal Code and Evidence Act.",
    topics: [
      topic("cr-murder", "criminal", "Murder and malice aforethought", "Elements of murder.", ["penal203", "penal204"]),
      topic("cr-burden", "criminal", "Burden and standard of proof", "Who must prove what.", ["evidence-s107"]),
    ],
  },
  {
    id: "civil-litigation",
    slug: "civil-litigation",
    name: "Civil Litigation [KSL]",
    code: "CPA / CPR 2010",
    level: "KSL",
    description: "Kenya School of Law ATP: pleadings, interlocutory applications and injunctions.",
    topics: [topic("cl-inj", "civil-litigation", "Injunctions", "Order 40 and the Giella principles.", ["giella", "mrao", "cpr-o40"])],
  },
];
export const unitList: LegalUnit[] = unitDefs.map((u) => ({
  ...u,
  documentCount: sources.filter((x) => x.unitId === u.id).length,
}));
export const unitName = (id: string) => unitList.find((u) => u.id === id)?.name ?? id;

// ---- Tutor topics -----------------------------------------------------------------------------
export interface TopicLang {
  rule: string;
  analogy: string;
  takeaway: string;
}
export interface Topic {
  id: string;
  title: string;
  unitId: string;
  re: RegExp;
  sourceIds: string[];
  briefId?: string;
  issue: string;
  rule: string;
  application: string;
  analogy: string;
  takeaway: string;
  socratic: [string, string];
  hint: string;
  counter: string[];
  bench: string[];
  sw: TopicLang;
}
export const topics: Topic[] = [
  {
    id: "death-penalty",
    title: "Mandatory death sentence (Muruatetu)",
    unitId: "constitutional",
    re: /muruatetu|mandatory (death|sentence)|death (sentence|penalty)/i,
    sourceIds: ["muruatetu", "muruatetu-2021", "penal204", "art50-2"],
    briefId: "muruatetu",
    issue: "Whether a mandatory death sentence for murder is consistent with the Constitution.",
    rule: "In {{muruatetu}} the Supreme Court held that the mandatory nature of the death sentence for murder under {{penal204}} is unconstitutional, because it denies the court discretion to hear mitigation before sentencing and undermines fair-trial rights (see {{art50-2}}). The death penalty itself was not abolished. The Supreme Court's later directions ({{muruatetu-2021}}) confine the decision to murder sentences.",
    application:
      "Identify the offence and the sentence prescribed. For murder, argue that the court should hear mitigation before sentencing. For any other offence with a mandatory sentence, address the 2021 directions before relying on Muruatetu.",
    analogy:
      "Imagine a teacher who must give every late student the same punishment without hearing why they were late. For murder sentencing, Muruatetu says the court must be able to hear the person's circumstances first.",
    takeaway:
      "Remember what was struck down: the mandatory nature of the sentence for murder, not the death penalty itself. Always check the 2021 directions.",
    socratic: [
      "If a statute fixes one sentence for every murder, what can the judge no longer consider?",
      "Does the decision abolish the death penalty, or only a feature of how it is imposed? Why does that distinction matter?",
    ],
    hint: "Read the Supreme Court decision alongside section 204 of the Penal Code, then check the 2021 directions.",
    counter: [
      "The State may argue that sentencing policy belongs to Parliament and that a fixed penalty promotes consistency.",
      "Opposing counsel may cite {{muruatetu-2021}} to argue the 2017 decision cannot be extended beyond murder sentences.",
    ],
    bench: [
      "What exactly did the Supreme Court strike down: the penalty or its mandatory character?",
      "How do the 2021 directions limit your reliance on the 2017 decision?",
    ],
    sw: {
      rule: "Katika {{muruatetu}}, Mahakama ya Juu iliamua kwamba adhabu ya lazima ya kifo kwa kosa la mauaji ({{penal204}}) ni kinyume cha Katiba, kwa sababu inamnyima hakimu uwezo wa kusikiliza hoja za kupunguza adhabu kabla ya hukumu. Adhabu ya kifo yenyewe haikufutwa. Maelekezo ya mwaka 2021 ({{muruatetu-2021}}) yalipunguza uamuzi huo kwa hukumu za mauaji pekee.",
      analogy:
        "Fikiria mwalimu anayelazimika kutoa adhabu ileile kwa kila mwanafunzi aliyechelewa bila kusikiliza sababu zake. Kwa hukumu ya mauaji, uamuzi huu unasema mahakama lazima isikie hali ya mtuhumiwa kwanza.",
      takeaway:
        "Kumbuka: kilichobatilishwa ni hali ya lazima ya adhabu kwa mauaji, si adhabu ya kifo yenyewe. Daima angalia maelekezo ya 2021.",
    },
  },
  {
    id: "murder",
    title: "Murder and malice aforethought",
    unitId: "criminal",
    re: /murder|malice aforethought/i,
    sourceIds: ["penal203", "penal204", "muruatetu"],
    issue: "Whether the accused's conduct amounts to murder.",
    rule: "Murder is the unlawful causing of death with malice aforethought ({{penal203}}). Malice aforethought is established by the circumstances listed in section 206, such as intent to kill or to cause grievous harm, or knowledge that the act will probably cause death. On sentencing, see {{penal204}} and {{muruatetu}}.",
    application:
      "Take the facts in turn: was there an unlawful act or omission, did it cause death, and which section 206 circumstance supports malice aforethought? Do not assume intent the facts do not supply.",
    analogy:
      "Think of two people who both cause a death: one planned to hurt the victim badly, the other made an honest mistake. The law separates them by asking what the accused intended or knew when acting.",
    takeaway: "Murder = unlawful killing + malice aforethought; section 206 tells you how malice is proved.",
    socratic: [
      "Apart from the death itself, what mental element must the prosecution prove for murder?",
      "From the facts of a problem question, which circumstances would let a court infer that mental element?",
    ],
    hint: "Compare sections 203 and 206 of the Penal Code.",
    counter: [
      "Defence counsel may argue the prosecution has not proved malice aforethought beyond reasonable doubt, pointing to the absence of intent.",
      "The prosecution may reply that knowledge that the act would probably cause death is enough under section 206.",
    ],
    bench: ["Which limb of section 206 do you rely on, and which fact proves it?", "What is the effect on sentence if murder is proved?"],
    sw: {
      rule: "Mauaji ni kusababisha kifo kinyume cha sheria kwa nia ovu ({{penal203}}). Nia ovu hubainishwa kwa mazingira yaliyoorodheshwa katika kifungu cha 206, kama nia ya kuua au kuumiza vibaya, au kujua kwamba kitendo kingesababisha kifo. Kuhusu adhabu, tazama {{penal204}} na {{muruatetu}}.",
      analogy:
        "Fikiria watu wawili waliosababisha kifo: mmoja alipanga kumdhuru, mwingine alikosea kwa bahati mbaya. Sheria inawatofautisha kwa kuangalia walichokusudia au kujua.",
      takeaway: "Mauaji = kuua kinyume cha sheria + nia ovu; kifungu cha 206 kinaonyesha jinsi nia ovu inavyothibitishwa.",
    },
  },
  {
    id: "fair-hearing",
    title: "Article 50 fair hearing",
    unitId: "constitutional",
    re: /article 50|article 47|fair hearing|fair trial|administrative action|presum(ed|ption) (of )?innocen/i,
    sourceIds: ["art50", "art50-2", "art47"],
    issue: "Whether the hearing meets the constitutional standard of fairness.",
    rule: "Article 50(1) protects a fair and public hearing before an independent and impartial court or tribunal ({{art50}}). Article 50(2) concerns accused persons in criminal trials, including the presumption of innocence ({{art50-2}}). Fair administrative action is separately protected by Article 47 ({{art47}}).",
    application:
      "Identify the type of decision first: a court dispute (Article 50(1)), a criminal trial (Article 50(2)) or an administrative decision (Article 47). Then connect each fact to the right guarantee, such as the independence of the decision-maker and the opportunity to be heard.",
    analogy:
      "Imagine your university deciding a dispute that affects you. A fair hearing means a genuine opportunity to present your side to an impartial decision-maker. The exact constitutional provision depends on the type of decision.",
    takeaway:
      "Do not conflate Article 47, Article 50(1), and Article 50(2); each has a different setting.",
    socratic: [
      "Is the decision-maker in your problem a court, an accused person's trial, or an administrative body? Why does that choice matter?",
      "Which Article would you cite for each, and what does each one guarantee?",
    ],
    hint: "Start with the text of Articles 47 and 50.",
    counter: [
      "Opposing counsel may argue the matter was administrative, so Article 47 and not Article 50 governs.",
      "The other side may say the applicant was given a chance to be heard and any defect was cured.",
    ],
    bench: ["Which limb of Article 50 do you rely on?", "Is the body an independent and impartial tribunal on these facts?"],
    sw: {
      rule: "Kifungu cha 50(1) kinalinda haki ya kusikilizwa kwa haki na hadharani mbele ya mahakama au chombo huru na kisichopendelea ({{art50}}). Kifungu cha 50(2) kinahusu washtakiwa katika kesi za jinai, ikiwemo dhana ya kutokuwa na hatia ({{art50-2}}). Hatua za kiutawala zenye haki zinalindwa na Kifungu cha 47 ({{art47}}).",
      analogy:
        "Fikiria chuo kikuu kinaamua mgogoro unaokuhusu. Kusikilizwa kwa haki ni nafasi ya kweli ya kueleza upande wako mbele ya mwamuzi asiyependelea.",
      takeaway: "Usichanganye Kifungu cha 47, 50(1) na 50(2); kila kimoja kina mazingira yake.",
    },
  },
  {
    id: "constitutional-pleading",
    title: "Pleading a constitutional petition (Anarita)",
    unitId: "constitutional",
    re: /anarita|reasonable precision|constitutional petition/i,
    sourceIds: ["anarita"],
    briefId: "anarita",
    issue: "Whether the constitutional petition is pleaded with sufficient precision.",
    rule: "A petitioner alleging a constitutional breach must set out with reasonable precision the provisions infringed and the manner in which they were infringed ({{anarita}}).",
    application:
      "List each constitutional provision relied on and, for each, state the facts showing how it was infringed. A vague allegation of 'breach of rights' risks being struck out.",
    analogy:
      "It is like telling a mechanic exactly which part of the car is faulty and how it fails, instead of saying 'the car is broken'. The court and the respondent need to know the case they must answer.",
    takeaway: "Name the provision, state the manner of the breach, and tie each to the facts.",
    socratic: [
      "What does the respondent need to know to answer a constitutional petition?",
      "How would you restructure a petition that only says 'my rights were violated'?",
    ],
    hint: "Look at how the High Court framed the pleading standard in Anarita.",
    counter: ["The respondent may seek to strike out the petition for failing to disclose which provisions were infringed."],
    bench: ["Where in your petition do you plead the manner of the infringement?"],
    sw: {
      rule: "Mwombaji anayedai ukiukaji wa Katiba lazima aeleze kwa usahihi unaofaa vifungu vilivyokiukwa na jinsi vilivyokiukwa ({{anarita}}).",
      analogy:
        "Ni kama kumwambia fundi gari ni sehemu gani hasa imeharibika na jinsi inavyoshindwa, badala ya kusema 'gari limeharibika'.",
      takeaway: "Taja kifungu, eleza namna ya ukiukaji, na uunganishe na ukweli wa kesi.",
    },
  },
  {
    id: "devolution",
    title: "Devolution and the Fourth Schedule",
    unitId: "constitutional",
    re: /devolution|county government|article 186|article 174|fourth schedule/i,
    sourceIds: ["art174", "art186"],
    issue: "Whether a function belongs to the national government or a county government.",
    rule: "Article 174 sets out the objects of devolution ({{art174}}), including self-governance and equitable sharing of resources. Article 186 provides that the functions and powers of national and county governments are distributed as set out in the Fourth Schedule ({{art186}}).",
    application:
      "Locate the function in the Fourth Schedule, then ask which level of government it is assigned to, and whether the challenged law or action respects that allocation.",
    analogy:
      "Think of a school where the Ministry sets the curriculum but the local board manages the building. The Fourth Schedule is the document that says who manages what.",
    takeaway: "Start with the Fourth Schedule: it answers who does what.",
    socratic: [
      "Which document allocates functions between the two levels of government?",
      "Which objects of devolution would support a county exercising a disputed function?",
    ],
    hint: "Read Articles 174 and 186 with the Fourth Schedule.",
    counter: ["The national government may argue the function is national policy and falls outside county competence."],
    bench: ["Where in the Fourth Schedule is the function allocated?"],
    sw: {
      rule: "Kifungu cha 174 kinaeleza malengo ya ugatuzi ({{art174}}), yakiwemo kujitawala na mgawanyo sawa wa rasilimali. Kifungu cha 186 kinasema majukumu ya serikali ya kitaifa na kaunti yamegawanywa kama ilivyo katika Jedwali la Nne ({{art186}}).",
      analogy:
        "Fikiria shule ambapo Wizara huweka mtaala lakini bodi ya eneo husimamia majengo. Jedwali la Nne ndilo linaloonyesha nani anasimamia nini.",
      takeaway: "Anza na Jedwali la Nne: linajibu nani anafanya nini.",
    },
  },
  {
    id: "injunction",
    title: "Interlocutory injunctions (Giella)",
    unitId: "civil-litigation",
    re: /injunction|giella|mrao|prima facie case|balance of convenience/i,
    sourceIds: ["giella", "mrao", "cpr-o40"],
    briefId: "giella",
    issue: "Whether the applicant is entitled to an interlocutory injunction.",
    rule: "A temporary injunction is sought under {{cpr-o40}}. The court applies {{giella}}: the applicant must show a prima facie case with a probability of success, that irreparable injury not compensable in damages would otherwise result, and, if in doubt, the balance of convenience. {{mrao}} explains that a prima facie case is more than an arguable case: the material must show an apparent infringement of a right calling for an explanation.",
    application:
      "Take the three limbs in order. Show the right and its apparent infringement, explain why damages would not be adequate, and, if the court is in doubt, why the balance of convenience favours your client.",
    analogy:
      "It is like asking a referee to pause a game before it ends: you must show you probably have a real claim, that waiting would cause harm money cannot repair, and that pausing is fairer than carrying on.",
    takeaway: "Three steps in order: prima facie case, irreparable injury, balance of convenience.",
    socratic: [
      "Before a trial, what must an applicant show to convince a court to hold the position still?",
      "Why would the court ask whether damages would be an adequate remedy?",
    ],
    hint: "Start with the three limbs in Giella, then read how Mrao defines the first limb.",
    counter: [
      "The respondent may argue the applicant has only an arguable case, which {{mrao}} says is not enough.",
      "The respondent may say damages would be adequate and the balance of convenience favours leaving the status quo.",
    ],
    bench: ["Which Giella limb is your weakest?", "What loss would the respondent suffer if the injunction issued?"],
    sw: {
      rule: "Zuio la muda hutafutwa chini ya {{cpr-o40}}. Mahakama hutumia {{giella}}: mwombaji lazima aonyeshe kesi ya awali yenye uwezekano wa kufaulu, madhara yasiyoweza kufidiwa kwa fidia ya fedha, na ikiwa kuna shaka, urari wa urahisi. {{mrao}} inaeleza kuwa kesi ya awali ni zaidi ya hoja inayoweza kujadiliwa.",
      analogy:
        "Ni kama kumwomba mwamuzi asimamishe mchezo kabla haujaisha: lazima uonyeshe una dai la kweli, kusubiri kungeleta madhara yasiyorekebishika kwa fedha, na kusimamisha ni haki zaidi.",
      takeaway: "Hatua tatu kwa mpangilio: kesi ya awali, madhara yasiyorekebishika, urari wa urahisi.",
    },
  },
  {
    id: "burden-of-proof",
    title: "Burden of proof",
    unitId: "criminal",
    re: /burden of proof|onus of proof|section 107|who (must|has to) prove/i,
    sourceIds: ["evidence-s107", "art50-2"],
    issue: "Which party carries the burden of proving the disputed fact.",
    rule: "Under {{evidence-s107}}, whoever desires the court to give judgment on a legal right or liability dependent on facts they assert must prove those facts exist. In a criminal trial this works with the presumption of innocence in {{art50-2}}.",
    application:
      "Identify who asserts each fact and who therefore bears the burden, then say whether the burden has been discharged on the evidence described.",
    analogy:
      "If you say your friend owes you money, it is for you to show it. Your friend does not have to prove they do not owe you.",
    takeaway: "The one who asserts must prove, and an accused is presumed innocent.",
    socratic: [
      "In a dispute, who asks the court for something, and what does that imply about proof?",
      "How does the presumption of innocence change the usual allocation in a criminal trial?",
    ],
    hint: "Read section 107 of the Evidence Act, then Article 50(2)(a).",
    counter: ["The other side may argue the burden had shifted to your client on a particular fact."],
    bench: ["Has the burden shifted at any point, and on what authority?"],
    sw: {
      rule: "Chini ya {{evidence-s107}}, yeyote anayetaka mahakama itoe hukumu kuhusu haki au dhima inayotegemea ukweli anaodai lazima athibitishe ukweli huo. Katika kesi ya jinai hili linaenda sambamba na dhana ya kutokuwa na hatia katika {{art50-2}}.",
      analogy: "Ukisema rafiki yako anakudai pesa, ni wajibu wako kuthibitisha. Rafiki hahitaji kuthibitisha kuwa hakudai.",
      takeaway: "Anayedai ndiye anayethibitisha, na mshtakiwa anadhaniwa hana hatia.",
    },
  },
  {
    id: "negligence",
    title: "Negligence and duty of care",
    unitId: "torts",
    re: /negligen|duty of care|neighbour|donoghue|caparo/i,
    sourceIds: ["donoghue", "caparo"],
    briefId: "donoghue",
    issue: "Whether the defendant owed the claimant a duty of care.",
    rule: "{{donoghue}} established the neighbour principle: take reasonable care to avoid acts or omissions you can reasonably foresee would injure those closely and directly affected. For new situations, {{caparo}} asks about foreseeability, proximity, and whether it is fair, just and reasonable to impose a duty. Both are English authorities that are persuasive in Kenyan courts.",
    application:
      "Apply the Caparo steps to the facts: was harm foreseeable, was there proximity between the parties, and would a duty be fair, just and reasonable? Then move to breach, causation and remoteness.",
    analogy:
      "If you build a stall beside a busy path, you must think about who might trip over it. The law asks who you could reasonably have in mind when you act.",
    takeaway: "Duty first: foreseeability, proximity, fair-just-reasonable. English cases are persuasive, not binding, in Kenya.",
    socratic: [
      "Whom should a manufacturer have in mind when it releases a product to the public?",
      "What extra limits does the law add before it imposes a duty in a new situation?",
    ],
    hint: "Compare the neighbour principle in Donoghue with the three-part approach in Caparo.",
    counter: ["The defendant may argue there was no proximity between the parties, so no duty arises under the Caparo approach."],
    bench: ["Is Donoghue binding here or persuasive, and why?"],
    sw: {
      rule: "{{donoghue}} ilianzisha kanuni ya jirani: chukua tahadhari ya kuridhisha kuepuka vitendo au kuacha ambavyo unaweza kutarajia vingemdhuru walioathirika kwa karibu. Katika hali mpya, {{caparo}} inauliza kuhusu uwezekano wa kutabiri madhara, ukaribu, na kama ni haki na busara kuweka wajibu. Zote ni mamlaka za Kiingereza zenye ushawishi katika mahakama za Kenya.",
      analogy:
        "Ukijenga kibanda kando ya njia yenye watu wengi, lazima ufikirie nani anaweza kujikwaa. Sheria huuliza ni nani ungeweza kumtarajia ulipotenda.",
      takeaway: "Wajibu kwanza: kutabirika, ukaribu, haki na busara. Kesi za Kiingereza ni za ushawishi tu Kenya.",
    },
  },
  {
    id: "privity",
    title: "Privity of contract",
    unitId: "contract",
    re: /privity|third part(y|ies)|dunlop|tweddle/i,
    sourceIds: ["dunlop", "cap23"],
    briefId: "dunlop",
    issue: "Whether a person who is not a party to the contract can enforce it.",
    rule: "Only a party to a contract can sue on it, and consideration must move from the person enforcing the promise ({{dunlop}}). English common law applies in Kenya through {{cap23}}. This demo corpus covers the general rule only; it does not include Kenyan authority on the exceptions, so check your lecturer's reading list for those.",
    application:
      "Identify who made the promise, who gave consideration, and whether the claimant is a party. If not, consider whether any recognised exception applies, and say plainly where you rely on authority outside your sources.",
    analogy:
      "If you and a friend agree that she will repair your laptop, your cousin cannot sue her for failing to do so, even if he would have enjoyed using it. Only the people who made the deal can enforce it.",
    takeaway: "General rule: only parties, and only those who gave consideration, can enforce a contract.",
    socratic: [
      "Who gave something in exchange for the promise in your problem?",
      "If someone only benefits from a contract, why might the law refuse to let them enforce it?",
    ],
    hint: "Read the facts of Dunlop v Selfridge and note who was a party to which contract.",
    counter: ["The defendant may argue the claimant is a stranger to the contract and gave no consideration."],
    bench: ["What authority do you rely on for any exception to the privity rule?"],
    sw: {
      rule: "Ni mhusika wa mkataba pekee anayeweza kuushtaki, na malipo (consideration) lazima yatoke kwa anayetekeleza ahadi ({{dunlop}}). Sheria ya kawaida ya Kiingereza inatumika Kenya kupitia {{cap23}}. Mkusanyiko huu wa majaribio unaeleza kanuni ya jumla tu, si vighairi.",
      analogy:
        "Ukikubaliana na rafiki atengeneze kompyuta yako, binamu yako hawezi kumshtaki asipotimiza, hata kama angefaidika. Ni waliofanya makubaliano pekee wanaoweza kuyatekeleza.",
      takeaway: "Kanuni ya jumla: wahusika pekee waliotoa malipo ndio wanaoweza kutekeleza mkataba.",
    },
  },
  {
    id: "duress",
    title: "Duress and undue influence",
    unitId: "contract",
    re: /duress|coercion|undue influence|pao on|barton/i,
    sourceIds: ["paoon", "barton", "pipeplastic"],
    briefId: "paoon",
    issue: "Whether consent to the contract was vitiated by duress or undue influence.",
    rule: "A contract procured by threats may be avoided if the threats were a reason for entering it ({{barton}}). For economic duress, the pressure must be illegitimate and leave no practical alternative, assessed by factors such as protest, independent advice and prompt avoidance ({{paoon}}). In Kenya, {{pipeplastic}} reminds us that courts will not rewrite a bargain unless coercion, fraud or undue influence is pleaded and proved.",
    application:
      "Identify the pressure, ask whether it was illegitimate, and test whether the claimant had a real alternative. Then consider protest, advice and delay, and remember that the vitiating factor must be pleaded and proved.",
    analogy:
      "Imagine agreeing to sign a deal only because someone threatens to destroy your market stall. Your signature is not truly free, and the law may let you undo the deal if you act promptly.",
    takeaway: "Pressure alone is not enough; it must be illegitimate, operative on the claimant, and proved.",
    socratic: [
      "What separates hard bargaining from pressure that makes consent unreal?",
      "What evidence would show the claimant had no practical alternative?",
    ],
    hint: "Compare the factors in Pao On with the plain-threat case in Barton v Armstrong.",
    counter: ["The other side may say you protested nothing, took no advice and delayed, so you affirmed the contract."],
    bench: ["Which Pao On factor is most helpful to your client?"],
    sw: {
      rule: "Mkataba uliopatikana kwa vitisho unaweza kubatilishwa ikiwa vitisho vilikuwa sababu moja ya kuingia ({{barton}}). Kwa shinikizo la kiuchumi, shinikizo lazima liwe haramu na lisiache njia mbadala ya kweli ({{paoon}}). Nchini Kenya, {{pipeplastic}} inakumbusha kuwa mahakama haziandiki upya mkataba isipokuwa shuruti, udanganyifu au ushawishi usiofaa umeelezwa na kuthibitishwa.",
      analogy:
        "Fikiria unasaini makubaliano kwa sababu mtu anatishia kuharibu kibanda chako cha soko. Sahihi yako si ya hiari ya kweli, na sheria inaweza kukuruhusu kubatilisha ukichukua hatua haraka.",
      takeaway: "Shinikizo pekee halitoshi; lazima liwe haramu, liathiri mdai, na lithibitishwe.",
    },
  },
  {
    id: "land-contract",
    title: "Contracts for land: section 3(3)",
    unitId: "contract",
    re: /(land|property).*(writing|written|contract|agreement)|section 3\(3\)|disposition of an interest/i,
    sourceIds: ["cap23-s3-3", "cap23"],
    issue: "Whether the land contract satisfies the statutory formalities.",
    rule: "A suit cannot be brought on a contract for the disposition of an interest in land unless the contract is in writing, signed by all parties, and each signature is attested by a witness present at signing ({{cap23-s3-3}}). The wider reception of English contract law is in {{cap23}}.",
    application:
      "Check each requirement in turn: writing, signature by all parties, and attestation. If one is missing, say the suit cannot be brought on the contract and consider any other route the facts allow.",
    analogy:
      "Buying a plot on a handshake is risky: the law asks for a signed, witnessed document before it lets you sue on a land deal.",
    takeaway: "Writing, signatures of all parties, and attestation: all three.",
    socratic: [
      "Why might the law insist on formalities for land deals but not for buying a phone?",
      "What three things would you check on a land sale agreement before advising a client?",
    ],
    hint: "Read section 3(3) of the Law of Contract Act.",
    counter: ["The defendant may argue the agreement was never attested, so no suit can be brought on it."],
    bench: ["Is every party's signature attested, and by whom?"],
    sw: {
      rule: "Kesi haiwezi kufunguliwa kwa mkataba wa uhamisho wa maslahi katika ardhi isipokuwa mkataba uko kwa maandishi, umesainiwa na pande zote, na kila sahihi imethibitishwa na shahidi ({{cap23-s3-3}}). Mapokezi mapana ya sheria ya mkataba ya Kiingereza yako katika {{cap23}}.",
      analogy: "Kununua kiwanja kwa mkono tu ni hatari: sheria inataka hati iliyosainiwa na kushuhudiwa kabla ya kukuruhusu kushtaki.",
      takeaway: "Maandishi, sahihi za pande zote, na ushahidi wa sahihi: yote matatu.",
    },
  },
  {
    id: "freedom-of-contract",
    title: "Freedom of contract (Pipeplastic)",
    unitId: "contract",
    re: /rewrite|freedom of contract|pipeplastic|national bank/i,
    sourceIds: ["pipeplastic", "cap23"],
    briefId: "pipeplastic",
    issue: "Whether the court may rewrite the agreement freely entered into by the parties.",
    rule: "A court cannot rewrite a contract for the parties; they are bound by its terms unless coercion, fraud or undue influence is pleaded and proved ({{pipeplastic}}). Kenyan contract law rests on the received common law ({{cap23}}).",
    application:
      "Identify the term complained of, show the parties agreed to it, and consider whether any vitiating factor has been pleaded and proved. If not, the court enforces the bargain.",
    analogy:
      "If two traders agree a price and a delivery date, a judge cannot later change the price because it now looks unfair to one of them.",
    takeaway: "Courts enforce the bargain made, absent a proved vitiating factor.",
    socratic: [
      "Why might a court hesitate to change a contract just because it has become unfavourable to one party?",
      "What would a party need to plead and prove to escape a bad bargain?",
    ],
    hint: "Read the holding in Pipeplastic, then look at the vitiating factors it names.",
    counter: ["The other side may say you freely agreed to the term and cannot now ask the court to rewrite it."],
    bench: ["What vitiating factor have you pleaded, and where is the evidence?"],
    sw: {
      rule: "Mahakama haiwezi kuandika upya mkataba kwa niaba ya wahusika; wamefungwa na masharti yake isipokuwa shuruti, udanganyifu au ushawishi usiofaa umeelezwa na kuthibitishwa ({{pipeplastic}}). Sheria ya mkataba ya Kenya inategemea sheria ya kawaida iliyopokelewa ({{cap23}}).",
      analogy: "Wafanyabiashara wawili wakikubaliana bei na tarehe ya kuwasilisha, hakimu hawezi baadaye kubadilisha bei kwa sababu inaonekana si ya haki kwa mmoja.",
      takeaway: "Mahakama hutekeleza makubaliano yaliyofanywa, isipokuwa kipengele cha kubatilisha kimethibitishwa.",
    },
  },
  {
    id: "offer-acceptance",
    title: "Offer and acceptance (Carlill)",
    unitId: "contract",
    re: /offer|acceptance|carlill|advertis|unilateral/i,
    sourceIds: ["carlill", "cap23"],
    briefId: "carlill",
    issue: "Whether a binding agreement was formed through offer and acceptance.",
    rule: "{{carlill}} held that an advertisement can be a binding unilateral offer, accepted by performing its conditions. It is English authority; it applies in Kenya through the reception of English common law in {{cap23}}.",
    application:
      "Ask whether the statement was definite enough to be an offer rather than an invitation to treat, who could accept it, and whether performance of the conditions amounted to acceptance.",
    analogy:
      "If a shop offers KES 5,000 to anyone who finds a lost item and returns it, the first person who does it can claim the reward without sending a reply.",
    takeaway: "A clear promise to the world can be accepted by doing what it asks.",
    socratic: [
      "What makes an advertisement a promise rather than just an invitation to deal?",
      "How can someone accept an offer without telling the offeror?",
    ],
    hint: "Read the facts of Carlill and note what the company did to show it meant to be bound.",
    counter: ["The other side may argue the advertisement was mere puffery or an invitation to treat, not an offer."],
    bench: ["What facts show an intention to be legally bound?"],
    sw: {
      rule: "{{carlill}} iliamua kuwa tangazo linaweza kuwa ofa ya upande mmoja yenye nguvu ya kisheria, inayokubaliwa kwa kutimiza masharti yake. Ni mamlaka ya Kiingereza; inatumika Kenya kupitia {{cap23}}.",
      analogy: "Duka likitoa KES 5,000 kwa yeyote atakayepata na kurejesha kitu kilichopotea, wa kwanza atakayefanya hivyo anaweza kudai zawadi bila kutuma jibu.",
      takeaway: "Ahadi wazi kwa umma inaweza kukubaliwa kwa kutimiza inachoomba.",
    },
  },
  {
    id: "consideration",
    title: "Consideration and past consideration",
    unitId: "contract",
    re: /consideration|roscorla|currie/i,
    sourceIds: ["currie-misa", "roscorla", "cap23"],
    issue: "Whether the promise is supported by good consideration.",
    rule: "Consideration is a benefit to the promisor or a detriment undertaken by the promisee in exchange for the promise ({{currie-misa}}). Past consideration, an act completed before the promise, is not good consideration ({{roscorla}}). Both are English authorities received into Kenyan law through {{cap23}}.",
    application:
      "Identify the promise and what was given in exchange, and ask whether the act came before or after the promise. Consideration must be sufficient but need not be adequate.",
    analogy:
      "Imagine agreeing to buy a classmate's textbook. Their promise to hand over the book and your promise to pay are the exchange. A later 'thank you' promise for something already done is not an exchange.",
    takeaway: "Look for something exchanged for the promise, and check the timing: past consideration fails.",
    socratic: [
      "What did each side give or give up in exchange for the promise in your problem?",
      "If the act was already finished before the promise was made, can it be the thing the promise was bought with?",
    ],
    hint: "Compare the definition in Currie v Misa with the timing point in Roscorla v Thomas.",
    counter: ["The defendant may say the promise came after the work was done, so there is no fresh consideration."],
    bench: ["Did the promisor request the act, and when was the promise made?"],
    sw: {
      rule: "Consideration ni faida kwa mwenye kuahidi au hasara anayoibeba mwenye kupokea ahadi kwa kubadilishana na ahadi ({{currie-misa}}). Consideration ya zamani, yaani kitendo kilichokamilika kabla ya ahadi, si consideration halali ({{roscorla}}). Zote ni mamlaka za Kiingereza zilizopokelewa Kenya kupitia {{cap23}}.",
      analogy: "Fikiria unakubali kununua kitabu cha mwanafunzi mwenzako. Ahadi yake ya kukupa kitabu na yako ya kulipa ndiyo kubadilishana. Ahadi ya 'asante' kwa jambo lililokwisha kufanyika si kubadilishana.",
      takeaway: "Tafuta kilichobadilishwa kwa ahadi na angalia wakati: consideration ya zamani haifai.",
    },
  },
  {
    id: "contract-general",
    title: "Contract law in Kenya",
    unitId: "contract",
    re: /contract/i,
    sourceIds: ["cap23"],
    issue: "Which rules of contract law govern the dispute.",
    rule: "Section 2(1) of the Law of Contract Act receives English common-law contract principles, subject to Kenyan written law and the stated modifications ({{cap23}}). Consideration is the value exchanged for a promise; it need not be an equal price.",
    application:
      "Start with the statutory reception rule, then identify the specific issue (formation, consideration, privity, vitiating factors) and check an authority for it. This small demo corpus does not cover every exception.",
    analogy:
      "Imagine agreeing to buy a classmate's textbook. Their promise to hand over the book and your promise to pay are the exchange. Start with the agreement the parties actually made.",
    takeaway:
      "Start with the statutory reception rule, then check a specific authority for the particular contract issue.",
    socratic: [
      "Where does Kenyan contract law get most of its general principles from?",
      "What specific contract issue does your problem raise, and what authority would you look for?",
    ],
    hint: "Read section 2(1) of the Law of Contract Act.",
    counter: ["The other side may argue the principle you rely on has not been received into Kenyan law."],
    bench: ["On what statutory basis do English authorities apply here?"],
    sw: {
      rule: "Kifungu cha 2(1) cha Law of Contract Act kinapokea kanuni za sheria ya kawaida ya mkataba ya Kiingereza, kwa kuzingatia sheria zilizoandikwa za Kenya ({{cap23}}). Consideration ni thamani inayobadilishwa kwa ahadi; si lazima iwe bei sawa.",
      analogy: "Fikiria unakubali kununua kitabu cha mwanafunzi mwenzako. Ahadi ya kukupa kitabu na ya kulipa ndiyo kubadilishana.",
      takeaway: "Anza na sheria ya mapokezi, kisha tafuta mamlaka mahususi kwa suala la mkataba.",
    },
  },
];
export const topicById = (id: string) => topics.find((t) => t.id === id);

// ---- Quizzes (answer keys stay server-side) ---------------------------------------------------
export interface QuizKey {
  correct?: string;
  keyPoints?: string[];
  explanation: string;
  expected: string;
}
export const quizQuestions: (import("@/types/api").QuizQuestion & { key: QuizKey })[] = [
  {
    id: "q1", unitId: "contract", topic: "Consideration", type: "mcq", sourceId: "currie-misa",
    prompt: "Which statement best captures consideration?",
    options: [
      { id: "a", text: "A written promise signed before a witness" },
      { id: "b", text: "A benefit to one party or detriment to the other given in exchange for the promise" },
      { id: "c", text: "An equal-value exchange of goods" },
      { id: "d", text: "A promise made in a deed only" },
    ],
    key: { correct: "b", expected: "A benefit/detriment given in exchange for the promise",
      explanation: "Consideration is a benefit to the promisor or a detriment to the promisee in exchange for the promise. It need not be adequate or equal in value." },
  },
  {
    id: "q2", unitId: "contract", topic: "Consideration", type: "mcq", sourceId: "roscorla",
    prompt: "Njeri washes Otieno's car unasked. Afterwards Otieno promises her KES 1,000. Is the promise supported by consideration?",
    options: [
      { id: "a", text: "Yes, because Njeri gave a benefit" },
      { id: "b", text: "Yes, because any promise to pay is binding" },
      { id: "c", text: "No, the work was past consideration when the promise was made" },
      { id: "d", text: "No, because the amount is too small" },
    ],
    key: { correct: "c", expected: "Past consideration is not good consideration",
      explanation: "The act was complete before the promise, so under Roscorla v Thomas it is past consideration. The doctrine has recognised exceptions that this demo corpus does not cover." },
  },
  {
    id: "q3", unitId: "contract", topic: "Offer and acceptance", type: "mcq", sourceId: "carlill",
    prompt: "In Carlill v Carbolic Smoke Ball Co, how was the unilateral offer accepted?",
    options: [
      { id: "a", text: "By writing to the company" },
      { id: "b", text: "By performing the conditions in the advertisement" },
      { id: "c", text: "By buying the product from a shop" },
      { id: "d", text: "By a court order" },
    ],
    key: { correct: "b", expected: "By performing the conditions",
      explanation: "Performance of the stated conditions supplied acceptance. Carlill is English authority applied in Kenya through the Law of Contract Act." },
  },
  {
    id: "q4", unitId: "contract", topic: "Privity", type: "mcq", sourceId: "dunlop",
    prompt: "What did Dunlop v Selfridge decide on who can enforce a contract?",
    options: [
      { id: "a", text: "Anyone who benefits from it" },
      { id: "b", text: "Only a party who also gave consideration" },
      { id: "c", text: "Only a company" },
      { id: "d", text: "Only a court-appointed trustee" },
    ],
    key: { correct: "b", expected: "Only a party to the contract, who gave consideration",
      explanation: "A stranger to a contract cannot enforce it, and consideration must move from the claimant." },
  },
  {
    id: "q5", unitId: "constitutional", topic: "Bill of Rights", type: "mcq", sourceId: "art50-2",
    prompt: "Which right is guaranteed to an accused person under Article 50(2)?",
    options: [
      { id: "a", text: "A guaranteed acquittal" },
      { id: "b", text: "The right to be presumed innocent until the contrary is proved" },
      { id: "c", text: "The right to choose the judge" },
      { id: "d", text: "Immunity from trial" },
    ],
    key: { correct: "b", expected: "Presumption of innocence",
      explanation: "Article 50(2)(a) provides that an accused person is presumed innocent until the contrary is proved." },
  },
  {
    id: "q6", unitId: "constitutional", topic: "Rights and sentencing", type: "mcq", sourceId: "muruatetu",
    prompt: "What did the Supreme Court hold in Muruatetu [2017]?",
    options: [
      { id: "a", text: "The death penalty is abolished" },
      { id: "b", text: "The mandatory nature of the death sentence for murder is unconstitutional" },
      { id: "c", text: "All mandatory sentences are unconstitutional" },
      { id: "d", text: "Courts may not consider mitigation" },
    ],
    key: { correct: "b", expected: "The mandatory death sentence for murder is unconstitutional",
      explanation: "The death penalty remains; its mandatory nature for murder was struck down. The 2021 directions confined the decision to murder sentences." },
  },
  {
    id: "q7", unitId: "constitutional", topic: "Devolution", type: "short", sourceId: "art186",
    prompt: "In one or two sentences, which document allocates functions between national and county governments, and under which Article?",
    key: { keyPoints: ["fourth schedule", "186"], expected: "The Fourth Schedule, under Article 186",
      explanation: "Article 186 provides that the functions and powers of the national and county governments are as set out in the Fourth Schedule." },
  },
  {
    id: "q8", unitId: "constitutional", topic: "Enforcing the Bill of Rights", type: "mcq", sourceId: "anarita",
    prompt: "What must a petitioner do under the Anarita principle?",
    options: [
      { id: "a", text: "Attach a police report" },
      { id: "b", text: "Plead with reasonable precision the provisions infringed and the manner of infringement" },
      { id: "c", text: "Seek leave of the Supreme Court" },
      { id: "d", text: "File within seven days" },
    ],
    key: { correct: "b", expected: "Plead provisions and manner of infringement with reasonable precision",
      explanation: "The Anarita principle requires reasonable precision in pleading constitutional violations." },
  },
  {
    id: "q9", unitId: "torts", topic: "Negligence", type: "mcq", sourceId: "caparo",
    prompt: "Which is NOT part of the Caparo approach to a duty of care in new situations?",
    options: [
      { id: "a", text: "Foreseeability of damage" },
      { id: "b", text: "Proximity of relationship" },
      { id: "c", text: "Fair, just and reasonable to impose a duty" },
      { id: "d", text: "A prior written contract between the parties" },
    ],
    key: { correct: "d", expected: "A prior written contract is not required",
      explanation: "Caparo asks about foreseeability, proximity and whether it is fair, just and reasonable. A contract is not required; Donoghue itself had none." },
  },
  {
    id: "q10", unitId: "torts", topic: "Negligence", type: "short", sourceId: "donoghue",
    prompt: "State Lord Atkin's neighbour principle in your own words.",
    key: { keyPoints: ["reasonabl", "foresee", "care"], expected: "Take reasonable care to avoid acts you can reasonably foresee would injure your neighbour",
      explanation: "You must take reasonable care to avoid acts or omissions you can reasonably foresee would injure those so closely affected that they ought to be in contemplation." },
  },
  {
    id: "q11", unitId: "criminal", topic: "Burden of proof", type: "mcq", sourceId: "evidence-s107",
    prompt: "Under section 107 of the Evidence Act, who bears the burden of proving a fact?",
    options: [
      { id: "a", text: "The judge" },
      { id: "b", text: "The party who asserts the fact and wants judgment dependent on it" },
      { id: "c", text: "Always the defendant" },
      { id: "d", text: "Always the State" },
    ],
    key: { correct: "b", expected: "The party asserting the fact",
      explanation: "Whoever desires judgment on a legal right or liability dependent on facts they assert must prove those facts exist." },
  },
  {
    id: "q12", unitId: "civil-litigation", topic: "Injunctions", type: "mcq", sourceId: "giella",
    prompt: "Which is the correct order of the Giella principles?",
    options: [
      { id: "a", text: "Balance of convenience, then prima facie case, then irreparable injury" },
      { id: "b", text: "Irreparable injury, then balance of convenience, then prima facie case" },
      { id: "c", text: "Prima facie case, then irreparable injury, then balance of convenience if in doubt" },
      { id: "d", text: "Prima facie case only" },
    ],
    key: { correct: "c", expected: "Prima facie case, irreparable injury, balance of convenience if in doubt",
      explanation: "Giella sets the three-step test, with balance of convenience considered where the court is in doubt." },
  },
  {
    id: "q13", unitId: "civil-litigation", topic: "Injunctions", type: "short", sourceId: "mrao",
    prompt: "What does Mrao say a 'prima facie case' is, in one or two sentences?",
    key: { keyPoints: ["right", "infring", "explanation"], expected: "A case showing an apparent infringement of a right that calls for an explanation from the other side",
      explanation: "On the material before it, the court sees an apparent infringement of a right calling for an explanation or rebuttal; a mere arguable case is not enough." },
  },
];

// ---- Past papers ------------------------------------------------------------------------------
export interface PaperKey {
  authorities: { sourceId: string; terms: string[] }[];
  outline: string[];
}
export const pastPapers: (PastPaperQuestion & { key: PaperKey })[] = [
  {
    id: "p1", title: "Past consideration and a promise to pay", institution: "University of Nairobi", year: 2024, unitId: "contract", level: "LLB", marks: 20,
    question: "Kamau, a mechanic, repairs Njeri's matatu without being asked while she is away. When she returns and sees the work she promises him KES 20,000, but later refuses to pay. Advise Kamau.",
    key: { authorities: [
      { sourceId: "roscorla", terms: ["roscorla", "past consideration"] },
      { sourceId: "currie-misa", terms: ["currie", "benefit", "detriment"] },
      { sourceId: "cap23", terms: ["law of contract act", "section 2"] } ],
      outline: ["Issue: is Njeri's later promise supported by consideration?", "Rule: consideration is a benefit/detriment given in exchange (Currie v Misa); past consideration is not good consideration (Roscorla v Thomas); English law received via Cap. 23 s.2(1)", "Application: repair preceded the promise and was not requested", "Conclusion: promise likely unenforceable, subject to any recognised exception you can support"] },
  },
  {
    id: "p2", title: "Interlocutory injunction against a sale", institution: "Kenya School of Law (ATP)", year: 2025, unitId: "civil-litigation", level: "KSL", marks: 25,
    question: "Your client's charged property is advertised for auction next week. The client says the chargee's statutory notices were defective. Advise on whether to seek an interlocutory injunction and on what principles it would be granted.",
    key: { authorities: [
      { sourceId: "giella", terms: ["giella"] },
      { sourceId: "mrao", terms: ["mrao", "prima facie"] },
      { sourceId: "cpr-o40", terms: ["order 40", "temporary injunction"] } ],
      outline: ["Issue: entitlement to an interlocutory injunction", "Rule: Order 40 CPR; Giella three limbs; Mrao on prima facie case", "Application: defective notices as the apparent infringement; damages and the auction", "Conclusion: apply by notice of motion with supporting affidavit"] },
  },
  {
    id: "p3", title: "Fair trial rights at a criminal hearing", institution: "Kenyatta University", year: 2024, unitId: "constitutional", level: "LLB", marks: 20,
    question: "Mutua is charged with robbery. The magistrate refuses him time to prepare his defence and tells him he must prove he was elsewhere. Discuss the constitutional issues.",
    key: { authorities: [
      { sourceId: "art50-2", terms: ["article 50(2)", "50(2)", "presumed innocent", "presumption of innocence"] },
      { sourceId: "art50", terms: ["article 50(1)", "fair hearing", "article 50"] },
      { sourceId: "evidence-s107", terms: ["section 107", "burden"] } ],
      outline: ["Issue: breach of the accused's fair-trial rights", "Rule: Art. 50(2) presumption of innocence and adequate time to prepare; burden of proof", "Application: refusal of time and reversal of the burden", "Conclusion: the proceedings are likely unfair; seek the appropriate remedy"] },
  },
  {
    id: "p4", title: "Contaminated product", institution: "Strathmore Law School", year: 2024, unitId: "torts", level: "LLB", marks: 20,
    question: "Baraka buys a bottled drink from a kiosk and later finds a piece of glass in it. He is injured. Discuss whether the manufacturer owes him a duty of care.",
    key: { authorities: [
      { sourceId: "donoghue", terms: ["donoghue", "neighbour"] },
      { sourceId: "caparo", terms: ["caparo", "proximity", "foreseeab"] } ],
      outline: ["Issue: duty of care owed by a manufacturer to a consumer", "Rule: neighbour principle (Donoghue); Caparo for new situations; English authority persuasive in Kenya", "Application: foreseeable consumer, proximity through the product chain", "Conclusion: a duty is likely owed; then breach, causation and damage"] },
  },
  {
    id: "p5", title: "Murder and sentencing", institution: "Moi University", year: 2023, unitId: "criminal", level: "LLB", marks: 25,
    question: "Achieng stabs Brian during a quarrel, intending to injure him seriously. Brian dies. Discuss her liability and the sentence the court may impose.",
    key: { authorities: [
      { sourceId: "penal203", terms: ["203", "malice aforethought", "206"] },
      { sourceId: "penal204", terms: ["204"] },
      { sourceId: "muruatetu", terms: ["muruatetu", "mitigation"] } ],
      outline: ["Issue: is Achieng liable for murder, and what sentence follows?", "Rule: Penal Code ss.203 and 206; s.204 and Muruatetu on sentencing", "Application: intent to cause grievous harm supports malice aforethought", "Conclusion: murder likely; court may hear mitigation before sentencing"] },
  },
  {
    id: "p6", title: "Benefit to a third party", institution: "University of Nairobi", year: 2025, unitId: "contract", level: "LLB", marks: 20,
    question: "Atieno contracts with a caterer to deliver food to her sister Chebet's wedding. The caterer fails to deliver. Chebet wishes to sue the caterer. Advise her.",
    key: { authorities: [
      { sourceId: "dunlop", terms: ["dunlop", "privity"] },
      { sourceId: "cap23", terms: ["law of contract act", "section 2"] } ],
      outline: ["Issue: can a non-party sue on a contract made for her benefit?", "Rule: privity (Dunlop v Selfridge); reception via Cap. 23", "Application: Chebet is not a party and gave no consideration", "Conclusion: Chebet likely cannot sue; Atieno may sue for her own loss"] },
  },
  {
    id: "p7", title: "Who runs the clinic?", institution: "Kabarak University", year: 2025, unitId: "constitutional", level: "LLB", marks: 20,
    question: "A county passes a law regulating level-4 hospitals. The national government says the function is national. Discuss how the dispute should be resolved.",
    key: { authorities: [
      { sourceId: "art186", terms: ["article 186", "fourth schedule"] },
      { sourceId: "art174", terms: ["article 174", "objects of devolution"] } ],
      outline: ["Issue: which level of government holds the function", "Rule: Art. 186 and the Fourth Schedule; objects in Art. 174", "Application: locate county health services in the Fourth Schedule", "Conclusion: depends on the schedule allocation; the county law stands only if within its function"] },
  },
  {
    id: "p8", title: "Pleading a constitutional petition", institution: "Kenya School of Law (ATP)", year: 2024, unitId: "civil-litigation", level: "KSL", marks: 20,
    question: "Your client wants to file a petition stating only that 'her constitutional rights were violated during her arrest'. Advise on the drafting of the petition.",
    key: { authorities: [
      { sourceId: "anarita", terms: ["anarita", "reasonable precision"] },
      { sourceId: "art50-2", terms: ["article 50", "50(2)"] } ],
      outline: ["Issue: sufficiency of the petition", "Rule: Anarita Karimi Njeru, reasonable precision", "Application: name each Article and plead how it was infringed", "Conclusion: redraft before filing to avoid being struck out"] },
  },
];
