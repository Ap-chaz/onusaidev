-- Fix jurisdiction & authority_weight labels on comparative and received English common-law cases
-- so foreign cases are never mislabeled as "KE · Binding", and strip internal note label from Dred Scott.

UPDATE legal_sources
SET jurisdiction = 'IN', authority_weight = 'persuasive_comparative'
WHERE id = 'kesavananda-bharati';

UPDATE legal_sources
SET jurisdiction = 'UG', authority_weight = 'persuasive_comparative'
WHERE id = 'ex-parte-matovu';

UPDATE legal_sources
SET jurisdiction = 'PK', authority_weight = 'persuasive_comparative'
WHERE id = 'state-v-dosso';

UPDATE legal_sources
SET jurisdiction = 'US',
    authority_weight = 'persuasive_comparative',
    treatment_note = 'Overturned by the 13th and 14th US Constitutional Amendments; classic negative illustration showing that formal legal compliance with an unjust text can produce morally catastrophic constitutionalism.'
WHERE id = 'dred-scott';

UPDATE legal_sources
SET jurisdiction = 'US', authority_weight = 'persuasive_comparative'
WHERE id = 'marbury';

UPDATE legal_sources
SET jurisdiction = 'UK', authority_weight = 'received_common_law'
WHERE id IN ('partridge-v-crittenden', 're-mcardle', 'lampleigh-v-brathwait');

-- Mirror jurisdiction & authority_weight updates on matching case_briefs rows
UPDATE case_briefs
SET jurisdiction = 'IN', authority_weight = 'persuasive_comparative'
WHERE id = 'kesavananda-bharati';

UPDATE case_briefs
SET jurisdiction = 'UG', authority_weight = 'persuasive_comparative'
WHERE id = 'ex-parte-matovu';

UPDATE case_briefs
SET jurisdiction = 'PK', authority_weight = 'persuasive_comparative'
WHERE id = 'state-v-dosso';

UPDATE case_briefs
SET jurisdiction = 'US', authority_weight = 'persuasive_comparative'
WHERE id IN ('dred-scott', 'marbury');

UPDATE case_briefs
SET jurisdiction = 'UK', authority_weight = 'received_common_law'
WHERE id IN ('partridge-v-crittenden', 're-mcardle', 'lampleigh-v-brathwait');
