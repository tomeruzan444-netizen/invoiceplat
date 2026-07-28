// מריץ את המיגרציות לפי הסדר, פעם אחת כל אחת.
// טבלת schema_migrations רושמת מה כבר רץ, כך שהרצה חוזרת בטוחה.
import { readdir, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connect } from './db.mjs'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations')

const client = await connect()

await client.query(`
  create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )
`)

const { rows } = await client.query('select name from schema_migrations')
const applied = new Set(rows.map((r) => r.name))

const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
let count = 0

for (const file of files) {
  if (applied.has(file)) {
    console.log(`דילוג  ${file} (כבר רץ)`)
    continue
  }

  const sql = await readFile(join(dir, file), 'utf8')
  process.stdout.write(`מריץ  ${file} ... `)

  // כל מיגרציה בטרנזקציה: או שהיא עוברת במלואה או שדבר לא משתנה.
  try {
    await client.query('begin')
    await client.query(sql)
    await client.query('insert into schema_migrations (name) values ($1)', [file])
    await client.query('commit')
    console.log('הצליח')
    count++
  } catch (err) {
    await client.query('rollback')
    console.log('נכשל')
    console.error(`\n${err.message}\n`)
    if (err.position) {
      const line = sql.slice(0, Number(err.position)).split('\n').length
      console.error(`שורה ${line} בקובץ ${file}`)
    }
    await client.end()
    process.exit(1)
  }
}

console.log(`\nהושלם. ${count} מיגרציות חדשות רצו.`)
await client.end()
