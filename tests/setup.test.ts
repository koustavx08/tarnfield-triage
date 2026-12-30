import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { schema } from "@/lib/db";
import { splitSql } from "@/lib/seed";

test("the hosted setup creates every table one statement at a time, and can run twice", async () => {
  const db = await PGlite.create("memory://");
  for (let i = 0; i < 2; i++) for (const s of splitSql(schema())) await db.query(s);
  const tables = await db.query<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema='public'");
  expect(tables.rows[0].n).toBe(schema().match(/create table/g)!.length);
  const triggers = await db.query("select distinct trigger_name from information_schema.triggers");
  expect(triggers.rows).toHaveLength(5);
});
