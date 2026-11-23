import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const clubUI = read('../../android-staging/app/src/main/assets/club-ui.js');
const clubCSS = read('../../android-staging/app/src/main/assets/club-premium.css');
const clubAPI = read('../src/clubs.mjs');
const greedy = read('../../android-staging/app/src/main/assets/original-games/greedy-classic-live.js');
const food = read('../../android-staging/app/src/main/assets/original-games/food-wheel-deluxe.html');

test('Android Club Photo uses a visible direct file picker and explicit Save',()=>{
  const method=clubUI.slice(clubUI.indexOf('  function editClubPhoto() {'),
    clubUI.indexOf('  function dissolveClub() {'));
  assert.match(method,/smallOverlay\('Change Club Photo'\)/);
  assert.match(method,/const picker=node\('input','sh-club-photo-picker',null,pickerLabel\)/);
  assert.match(method,/picker\.type='file'/);
  assert.match(method,/picker\.accept='image\/\*'/);
  assert.match(method,/await encodeAvatar\(selected\)/);
  assert.match(method,/save\.disabled=true/);
  assert.match(method,/mutate\('avatar',\{club:mine\.id,avatar:encoded\},home\)/);
  assert.doesNotMatch(method,/\.click\(\)/,'do not use a synthetic file-picker click in WebView');
  assert.match(clubCSS,/\.sh-club-photo-select/);
  assert.match(clubCSS,/\.sh-club-photo-picker/);
  assert.match(clubCSS,/\.sh-club-photo-preview/);
  assert.match(clubAPI,/UPDATE sharika_clubs SET avatar=\? WHERE id=\? AND owner=\?/);
});

test('Dismiss is owner-only, handles UTF-16 emoji confirmation and safe retry',()=>{
  const method=clubUI.slice(clubUI.indexOf('  function dissolveClub() {'),
    clubUI.indexOf('  function quickActions() {'));
  assert.match(method,/input\.maxLength=Math\.max\(8,mine\.name\.length\)/);
  assert.match(method,/input\.value\.trim\(\)===mine\.name/);
  assert.match(method,/agree\.checked/);
  assert.match(method,/confirm_name:mine\.name,confirm_id:mine\.id/);
  assert.match(clubAPI,/if\(club\.owner!==uid\)return error\('owner_required',403\)/);
  assert.match(clubAPI,/if\(club\.status==='dissolved'\)return ok\(\{dissolved:true,already_dissolved:true\}\)/);
  assert.match(clubAPI,/DELETE FROM sharika_club_members WHERE club=\?/);
});

test('Greedy artwork does not render black letterbox bands or stretch the wheel',()=>{
  assert.match(greedy,/background:linear-gradient\(180deg,/);
  assert.doesNotMatch(greedy,/overflow:hidden!important;background:#050708/);
  assert.match(greedy,/aspect-ratio:1080 \/ 1617!important/);
  assert.match(greedy,/#hubLabel\{font-size:clamp/);
});

test('Food Deluxe drawing phase is legible without covering the result wheel',()=>{
  assert.match(food,/T\.ph=tx\('',540,868,32/);
  assert.match(food,/T\.ph\.textContent=phase==='bet'\?'Bet Time':phase==='spin'\?'DRAWING'/);
  assert.match(food,/phase==='result'\?'RESULT'/);
  assert.match(food,/T\.ph\.style\.background='rgba\(88,40,11,\.72\)'/);
});


test('Greedy expected late bets and weak network never open a blocking notice',()=>{
  assert.match(greedy,/gameStatus\.id='sharika-greedy-status-notice'/);
  assert.match(greedy,/wheelCenter\.classList\.toggle\('greedy-spin-phase',spinning\)/);
  assert.match(greedy,/if\(spinning\)wheelCenter\.textContent='DRAWING'/);
  assert.match(greedy,/pointer-events:none!important/);
  assert.match(greedy,/if\(reason==='betting_closed'\)return/);
  assert.match(greedy,/if\(reason==='betting_closed'\)\{[\s\S]*?void refresh\(\);return false/);
  assert.match(greedy,/showStatus\('Reconnecting to verified game server…','connection',0\)/);
  assert.match(greedy,/if\(statusMode==='connection'\)hideStatus\(\)/);
  assert.doesNotMatch(greedy,/const toast=message=>show\('<h3>Game Notice/);
  assert.match(greedy,/function finishVerified\(r,round\)/,
    'A verified result popup remains available separately from status notices');
});
