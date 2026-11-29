import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeRecipes, questionsForStage } from '../../lib/research/recipe';
import { evaluatePassRule, parseMoneyUsd } from '../../lib/research/pass-rules';
import {
  OUTSYSTEMS_CAMPAIGN_RECIPE,
  OUTSYSTEMS_FINTECH_SUBCAMPAIGN_RECIPE,
  OUTSYSTEMS_OFFER_RECIPE,
} from '../../lib/research/starter-recipes';

const offer = { level: 'offer' as const, ...OUTSYSTEMS_OFFER_RECIPE };
const campaign = { level: 'campaign' as const, ...OUTSYSTEMS_CAMPAIGN_RECIPE };
const sub = { level: 'subcampaign' as const, ...OUTSYSTEMS_FINTECH_SUBCAMPAIGN_RECIPE };

test('merge keeps offer questions and adds sub-campaign questions in order', () => {
  const r = mergeRecipes([offer, campaign, sub]);
  assert.deepEqual(r.questions.map((q) => q.key), ['runs_outsystems', 'app_estate_size', 'licence_renewal', 'revenue_public', 'migration_intent', 'payments_stack', 'compliance_pressure']);
  assert.equal(r.origin.payments_stack, 'subcampaign');
  assert.equal(r.origin.runs_outsystems, 'offer');
});

test('later level overrides a field by key and records origin', () => {
  const r = mergeRecipes([offer, { level: 'campaign', questions: [{ key: 'revenue_public', pass_rule: { min: 20_000_000, max: 300_000_000 } }], overrides: {} }]);
  const q = r.questions.find((x) => x.key === 'revenue_public')!;
  assert.deepEqual(q.pass_rule, { min: 20_000_000, max: 300_000_000 });
  assert.equal(q.question, 'What is their annual revenue, from a public source?');
  assert.equal(r.origin.revenue_public, 'campaign');
});

test('enabled:false at a lower level removes the question', () => {
  const r = mergeRecipes([offer, campaign, { level: 'subcampaign', questions: [{ key: 'licence_renewal', enabled: false }], overrides: {} }]);
  assert.ok(!r.questions.some((q) => q.key === 'licence_renewal'));
});

test('overrides merge: sub-campaign industries win, offer revenue band kept', () => {
  const r = mergeRecipes([offer, campaign, sub]);
  assert.deepEqual(r.overrides.industries, ['FinTech']);
  assert.deepEqual(r.overrides.revenue_usd, { min: 50_000_000, max: 500_000_000 });
  assert.equal(r.overrides.signal_max_age_days, 60);
});

test('an invalid merged question throws with the key named', () => {
  assert.throws(() => mergeRecipes([{ level: 'campaign', questions: [{ key: 'new_q', question: 'x?' }], overrides: {} }]), /new_q/);
});

test('stage filter', () => {
  const r = mergeRecipes([offer]);
  assert.deepEqual(questionsForStage(r, 1).map((q) => q.key), ['runs_outsystems']);
});

test('pass rules: enum, money band, missing value', () => {
  const r = mergeRecipes([offer]);
  const os = r.questions.find((q) => q.key === 'runs_outsystems')!;
  const rev = r.questions.find((q) => q.key === 'revenue_public')!;
  assert.equal(evaluatePassRule(os, 'Likely').pass, true);
  assert.equal(evaluatePassRule(os, 'No').pass, false);
  assert.equal(evaluatePassRule(os, null).pass, false);
  assert.equal(evaluatePassRule(rev, '$140M').pass, true);
  assert.match(evaluatePassRule(rev, '30000000').reason, /below \$50M/);
  assert.equal(evaluatePassRule(rev, '1.2B').pass, false);
  assert.equal(parseMoneyUsd('USD 120 million'), 120_000_000);
});
