import assert from "node:assert/strict";
import test from "node:test";
import { controlPurchases, controlWeeks } from "./signa-control-data";
const order = (id: string, orderedAt: string, status = "INVOICED", kg = 10) => ({id,orderedAt,status,volumeKg:kg,totalAmount:100});
test("purchase window includes exactly 30 São Paulo calendar days, excludes future/cancelled",()=>{
 const rows=[order("start","2026-11-07T12:00:00Z"),order("old","2026-11-06T12:00:00Z"),order("today","2026-12-07T02:00:00Z"),order("future","2026-12-07T03:00:00Z"),order("cancelled","2026-12-01T12:00:00Z","CANCELLED")];
 assert.deepEqual(controlPurchases(rows,"2026-12-06",30).map(row=>row.id),["start","today"]);
 assert.equal(controlPurchases(rows,"2026-12-06",null).length,3);
});
test("weekly drilldown conserves purchases and fills missing weeks without imaginary values",()=>{
 const rows=controlPurchases([order("a","2026-12-06T12:00:00Z"),order("b","2026-12-01T12:00:00Z","INVOICED",5),order("c","2026-11-23T12:00:00Z")],"2026-12-06",90);
 const weeks=controlWeeks(rows,"2026-12-06");
 assert.equal(weeks.length,8); assert.deepEqual(weeks.at(-1),{day:"2026-11-30",orders:2,kg:15,value:200});
 assert.equal(weeks.reduce((sum,row)=>sum+row.kg,0),25);assert.equal(weeks[0]?.kg,0);
});
