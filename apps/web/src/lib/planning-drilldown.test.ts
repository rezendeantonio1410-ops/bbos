import test from 'node:test';
import assert from 'node:assert/strict';
import { applyActuals, computePlan, sanitizeAssumptions } from '@bbos/shared';
import { planningExpenseBreakdown } from './planning-drilldown';
test('expense drilldown reconciles visible months, start month and actual excess without double counting', () => {
 const a = sanitizeAssumptions({ annualRevenue:120000, contributionMarginPercent:50, expenses:[{id:'rent',label:'Aluguel',monthly:1000},{id:'system',label:'Sistema',monthly:100,startMonth:10}], marketingMonthly:200, marketingPercentOfRevenue:1 });
 const r = applyActuals(computePlan(a), { firstDataMonth:8,currentMonth:12,months:[{month:11,revenue:20000,expenses:1800,marketing:800}] });
 const b = planningExpenseBreakdown(a,r);
 assert.equal(b.rows[0]?.months,5); assert.equal(b.rows[0]?.amount,5000);
 assert.equal(b.rows[1]?.months,3); assert.equal(b.rows[1]?.amount,300);
 assert.equal(b.expenseAdjustment,700);
 assert.equal(b.marketingPremise+b.marketingAdjustment,r.totals.marketing);
 assert.equal(b.expensePremise+b.expenseAdjustment+b.marketingPremise+b.marketingAdjustment,b.total);
});
test('future year includes all months and does not create a ledger adjustment', () => {
 const a=sanitizeAssumptions({expenses:[{id:'x',label:'Seguro',monthly:12.5,startMonth:4}],marketingMonthly:10});
 const r=computePlan(a); const b=planningExpenseBreakdown(a,r);
 assert.equal(b.rows[0]?.months,9); assert.equal(b.rows[0]?.amount,112.5);
 assert.equal(b.expenseAdjustment,0); assert.equal(b.marketingAdjustment,0); assert.equal(b.total,232.5);
});
