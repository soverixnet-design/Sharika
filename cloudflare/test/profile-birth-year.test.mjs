import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const start=source.indexOf('  function birthdateFromUi(');
const end=source.indexOf('  function manualCountryCode(',start);
assert.ok(start>0&&end>start,'birth-date helpers are included in the Android adapter');
const helpers=runInNewContext(source.slice(start,end)+
  '\n({birthdateFromUi,birthdateFromInput,birthdateMax})');

test('signup uses one native date field instead of three long dropdowns',()=>{
  assert.match(source,/name="birthdate" type="date"/);
  assert.match(source,/min="1900-01-01"/);
  assert.match(source,/max="\'\+birthdateMax\(\)\+\'"/);
  assert.doesNotMatch(source,/name="birth_year"|name="birth_month"|name="birth_day"/);
  assert.match(source,/birthdate:birthdateFromInput\(form\.elements\.birthdate\.value\)/);
});

test('date input is capped at the latest date that satisfies the 13-year minimum age',()=>{
  const maximum=helpers.birthdateMax();
  assert.match(maximum,/^\d{4}-\d{2}-\d{2}$/);
  const maxDate=new Date(maximum+'T00:00:00Z');
  const today=new Date();
  const cutoff=new Date(Date.UTC(today.getUTCFullYear()-13,today.getUTCMonth(),today.getUTCDate()));
  assert.equal(maxDate.toISOString().slice(0,10),cutoff.toISOString().slice(0,10));
});

test('valid birth dates are converted to API ISO format',()=>{
  assert.equal(helpers.birthdateFromInput('2000-09-28'),'2000-09-28');
  assert.equal(helpers.birthdateFromInput('2000-02-29'),'2000-02-29');
  assert.throws(()=>helpers.birthdateFromInput('2001-02-29'),/valid birth date/);
  assert.throws(()=>helpers.birthdateFromInput(''),/birth date/);
  assert.throws(()=>helpers.birthdateFromInput('2016-09-28'),/at least 13 years old/);
});

test('under-13 DOB is rejected before sending and backend policy remains required',()=>{
  const now=new Date(),year=now.getUTCFullYear()-13;
  const mm=String(now.getUTCMonth()+1).padStart(2,'0');
  const dd=String(now.getUTCDate()).padStart(2,'0');
  assert.equal(helpers.birthdateFromInput(`${year}-${mm}-${dd}`),`${year}-${mm}-${dd}`);
  assert.match(source,/message==='invalid_profile'/);
});
