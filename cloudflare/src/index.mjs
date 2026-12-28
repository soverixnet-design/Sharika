import {vipThemePrice,buyTheme,galleryPhotoKey} from './theme-purchases.mjs';
import {handleClub,settleClubWeeks,settleClubMonthlyRewards} from './clubs.mjs';
import {handleLocation} from './profile-location.mjs';
import {handleNotificationApp,pushMessage,notifyUser,deliverNotification} from './notifications.mjs';
// Transaction receipts are recorded by the corresponding verified business handlers.
import { verifyFirebaseToken } from './auth.mjs';
import { allowSensitiveAction } from './security-rate-limit.mjs';
import { handleVoiceOperation,forceCloseMicrophone } from './sfu.mjs';
import { handleRoomModeration,handleRoomBanList,handleRoomAdminAssignment,handleRoomKickHistory,isRoomAdmin } from './moderation.mjs';
import {readRoomAccessLock,writeRoomAccessLock} from './room-access-lock.mjs';
import { handleSellerApp } from './sellers.mjs';
import { handleFamilyApp } from './family.mjs';
import {handleAgencyApp,agencyGiftEarningStatements} from './agency.mjs';
import {MUSIC_LIBRARY_OBJECT,musicTitle} from './music-library.mjs';
import {recordAgencyRoomActivity} from './agency-room-time.mjs';
import { syncFamilyGoogleSheetIfDue } from './family-sheets.mjs';
import { listPublicBanners } from './banners.mjs';
import {listRoomBanners} from './room-banners.mjs';
import {listRoomThemes,roomThemeId,catalogThemeImage,validateCatalogTheme} from './room-themes.mjs';
import { handleDailyApp } from './daily.mjs';
import { handlePremiumApp,readSvipLevel,publicSvipSelect } from './premium.mjs';
import { handleBondApp,roomBondPairs,expireBondInvites } from './bonds.mjs';
import {readCpRewardBoard,settleLastCpWeek} from './cp-rewards.mjs';
import { handleEventApp } from './events.mjs';
import {readGameCatalog,gameAcceptsBets} from './game-catalog.mjs';
import {handlePrivateCenter,centerPublished} from './private-center.mjs';
import {handleHostedGameInternal} from './hosted-game-wallet-internal.mjs';
import {readCenterRankings} from './center-rankings.mjs';
import {readPublishedProfileLayouts} from './profile-layout.mjs';
import { handleInviteApp, resolveInviter, signupCoins, signupReferralStatements } from './invites.mjs';
import {readInviteRules} from './invite-rules.mjs';
import {inviteDeviceDigest,inviteDeviceBinding} from './invite-device.mjs';
import { handleAdminOperation, readGiftRankings } from './admin.mjs';
import { handleOpeningApp } from './opening.mjs';
import { handleGameRequest, settleDueBets } from './games.mjs';
import {handleOriginalGameRequest,settleOriginalDueBets} from './original-games.mjs';
import {handleRecoveredOriginalGameRequest,settleRecoveredOriginalDueBets} from './recovered-original-games.mjs';
import {handleRecoveredOriginalSlotRequest} from './recovered-original-slots-api.mjs';
import {handleRecoveredB45Request} from './recovered-b45-api.mjs';
import {handleRecoveredCrashRocketRequest} from './recovered-crash-rocket-api.mjs';
import {handleRecoveredOceanHunterRequest} from './recovered-ocean-hunter-api.mjs';
import {handleKurdistanBridgeRequest} from './kurdistan-bridge-api.mjs';
import {handleMrMarWebSocket} from './mrmar-router.mjs';
import {handleFoodDeluxe,settleFoodDueBets,handleGreedyBaby,settleGreedyBabyDueBets} from './food-wheel-deluxe.mjs';
import {handleSoveraGaddy} from './sovera-gaddy.mjs';
import {handleCleopatra} from './cleopatra.mjs';
import {handleRoyalAce} from './royal-ace.mjs';
import {handleRoyalSlots} from './royal-slots.mjs';
import {handleFruitRoyaleRequest,settleFruitDueBets} from './fruit-royale.mjs';
import {handleGreedyRequest,settleGreedyDueBets} from './greedy-wheel.mjs';
import {handleGreedyClassicRequest,settleGreedyClassicDueBets} from './greedy-classic.mjs';
import {readExchangeRate,respondRate,exchangeCredit,MAX_DIAMONDS} from './exchange-rate.mjs';
import {readEquipped,readRoomEquipped,handleCosmeticApp,publicAppearanceSelect} from './cosmetics.mjs';
import {activeSpecial,activeSpecialSelect} from './special-ids.mjs';
import { drawLuckyGift, luckyGiftBenefits, nonRedeemableLuckyEconomy, LUCKY_ODDS } from './lucky-gifts.mjs';
import {handleLuckyBoxApp} from './lucky-box.mjs';
import {handleCoinEnvelope,settleExpiredCoinPackets} from './coin-envelope.mjs';
import {handleInviteLanding} from './invite-link.mjs';
import {handlePublicAccountDeletion,handleAdminAccountDeletion} from './account-deletion.mjs';
import {handlePublicPrivacyPolicy} from './privacy-policy.mjs';
import {handlePlayBillingApp,syncSvipVoidedPurchases} from './play-billing.mjs';
import {servePublicMedia} from './admin-media.mjs';
import {roomWeekStartUTC} from './room-weekly-rewards.mjs';
import {searchVerifiedRooms} from './room-search.mjs';
import {readRankingRewardPreview} from './ranking-rewards.mjs';
import {handleRoleApplicationApp} from './role-applications.mjs';
import {readPublicShowcase} from './profile-showcase.mjs';
import {playVirtualOnly,playVirtualConfigured,playVirtualRouteBlocked} from './play-virtual-only.mjs';
import {reserveGlobalPublicNo} from './global-public-ids.mjs';
import {syncGlobalPublicProfile,findGlobalPublicProfile} from './unified-public-profiles.mjs';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const PUBLIC_ID = /^[0-9]{8}$/;
const PUBLIC_OR_SPECIAL_ID = /^[0-9]{1,10}$/;
const ROOM_THEMES = new Set(['mid','gold','ocean','rose','forest','sunset','photo']);
const ROOM_SEAT_FRAMES = new Set(['grad','gold','neon','sq']);
const MAX_BODY = 20_000;
const PROFILE_FRAMES = new Set([
  '', 'phoenix-fire', 'ice-wings', 'royal-dragon', 'vip7',
  'royal-gold', 'violet-love', 'ice-admin', 'golden-dragon',
  'ice-dragon', 'violet-phoenix', 'castle-flag',
  'lion-queen', 'phoenix-queen', 'tiger-queen'
]);
const PROFILE_MEDALS = new Set(['', 'bronze', 'silver', 'gold', 'top-host']);
const PROFILE_NAME_TAGS = new Set(['', 'legend']);
const PROFILE_ENTRIES = new Set([
  '', 'phoenix', 'dragon-queen', 'ice-king', 'castle-flag',
  'lion-queen', 'phoenix-queen', 'tiger-queen'
]);
const enc = new TextEncoder();

function reply(payload, status = 200, cors = {}) {
  return new Response(JSON.stringify(payload), { status, headers: { ...JSON_HEADERS, ...cors } });
}
function fail(code, status, cors) { return reply({ error: code }, status, cors); }
function txt(value, limit) { return typeof value === 'string' ? value.trim().slice(0, limit) : ''; }
function publicId(n) { return String(n).padStart(8, '0'); }
function roomPresence(env) {
  // Each Worker has its own Durable Object namespace. Keep the existing
  // room-presence object so joins, heartbeats, departures and reads agree.
  const environment = env.SHARIKA_ENV === 'production' ? 'production' : 'staging';
  return env.VOICE_ROOMS.getByName('sharika:presence:' + environment);
}
// Only the same environment's verified presence is linked to public ID.
async function profilePresence(env,authUid) {
  if(!authUid||!env.VOICE_ROOMS)return {online:false,room_id:null};
  try {
    const result=await roomPresence(env).presenceUser(authUid);
    const id=String(result?.room_id||'');
    return {online:result?.online===true,room_id:PUBLIC_ID.test(id)?id:null};
  } catch(error) {
    console.warn('public_profile_presence_unavailable',
      error instanceof Error?error.message:'unknown');
    return {online:false,room_id:null};
  }
}
function svipAppearance(user,equipped={},level=Number(user?.svip_level)||0) {
  const n=Number(level);
  const appearance={
    frame_style:equipped.frame_style??user.frame_style??'',
    entry_style:equipped.entry_style??user.entry_style??'',
    medal_style:equipped.medal_style??user.medal_style??'',
    name_tag_style:equipped.name_tag_style??user.name_tag_style??'',
    svip_level:0
  };
  if(Number.isInteger(n)&&n>=1&&n<=8){
    const key=String(n).padStart(2,'0');
    // Existing SVIP accounts fall back to the level art, but a Backpack
    // equipment choice (including unequip) always wins.
    if(!Object.prototype.hasOwnProperty.call(equipped,'frame_style'))
      appearance.frame_style='svip-frame-'+key;
    if(!Object.prototype.hasOwnProperty.call(equipped,'medal_style'))
      appearance.medal_style='svip-medal-'+key;
    if(!Object.prototype.hasOwnProperty.call(equipped,'name_tag_style'))
      appearance.name_tag_style='svip-tag-'+key;
    appearance.svip_level=n;
  }
  return appearance;
}
function showProfile(user) {
  if (!user) return null;
  return {
    user_id: user.auth_uid, public_id: publicId(user.public_no),
    name: user.name, country: user.country, birthdate: user.birthdate,
    minor: !!user.minor, pic: user.pic, cover: user.cover, bio: user.bio,
    frame_style: user.frame_style || '', entry_style: user.entry_style || '',
    medal_style: user.medal_style || '', name_tag_style: user.name_tag_style || '',
    coins: user.coins, diamonds: user.diamonds, xp: user.xp,
    wealth_level: user.wealth_level, charm_level: user.charm_level, status: user.status
  };
}
function ageFromDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(raw + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== raw) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - date.getUTCFullYear();
  if (today.getUTCMonth() < date.getUTCMonth() ||
      (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate())) age--;
  return age >= 13 && age <= 120 ? age : null;
}
async function readBody(request) {
  // A Content-Length header can be omitted or forged. Enforce the JSON cap
  // while consuming the stream so an oversized request cannot allocate an
  // unbounded string in a 128 MB Worker isolate before validation runs.
  const byteCap=MAX_BODY*4;
  const declared=Number(request.headers?.get?.('content-length'));
  if(Number.isFinite(declared)&&declared>byteCap)
    throw new Error('body_too_large');
  let body='';
  if(request.body&&typeof request.body.getReader==='function'){
    const reader=request.body.getReader(),decoder=new TextDecoder();
    let received=0;
    try{
      while(true){
        const next=await reader.read();
        if(next.done)break;
        received+=next.value?.byteLength||0;
        if(received>byteCap){await reader.cancel();throw new Error('body_too_large');}
        body+=decoder.decode(next.value,{stream:true});
        if(body.length>MAX_BODY){await reader.cancel();throw new Error('body_too_large');}
      }
      body+=decoder.decode();
    }finally{reader.releaseLock();}
  }else body=await request.text();
  if(body.length>MAX_BODY)throw new Error('body_too_large');
  const parsed = body ? JSON.parse(body) : {};
  if (typeof parsed !== 'object' || !parsed || Array.isArray(parsed)) throw new Error('invalid_body');
  return parsed;
}
function corsFor(request, env) {
  const origin = request.headers.get('origin');
  const list = (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  if (origin && !list.includes(origin)) return null;
  if (!origin) return {};
  return {
    'access-control-allow-origin': origin, 'vary': 'Origin',
    'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,idempotency-key,x-sharika-device-proof',
  };
}
async function me(db, uid) {
  return db.prepare('SELECT * FROM sharika_users WHERE auth_uid = ?').bind(uid).first();
}
// Synchronize only public profile fields with the shared global ID registry.
// No wallet, room membership or sensitive account attributes are copied.
function schedulePublicProfileSync(env,user,ctx) {
  if(!user)return;
  const task=syncGlobalPublicProfile(env.SHARIKA_ID_DB,user,
    playVirtualOnly(env)?'play_virtual':'staging'
  ).catch(e=>console.warn('public_directory_sync_pending',
    e instanceof Error?e.message:'unknown'));
  if(ctx?.waitUntil){ctx.waitUntil(task);return;}
  return task;
}
async function assertActive(db, uid) {
  const user = await me(db, uid);
  if (!user) throw new Error('profile_not_found');
  if (user.status !== 'active') throw new Error('profile_unavailable');
  return user;
}
async function roomAndMember(db, roomId, uid) {
  const [rooms, members] = await db.batch([
    db.prepare('SELECT * FROM sharika_rooms WHERE id=?').bind(roomId),
    db.prepare('SELECT * FROM sharika_room_members WHERE room_id=? AND user_id=?').bind(roomId, uid)
  ]);
  const room = rooms.results[0];
  if (!room) throw new Error('room_not_found');
  return { room, member: members.results[0] ?? null };
}
function b64url(input) {
  const data = input instanceof Uint8Array ? input : enc.encode(input);
  let binary = ''; for (const n of data) binary += String.fromCharCode(n);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function createVoiceToken(env, uid, room, publish, owner) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: env.LIVEKIT_API_KEY, sub: 'sharika:' + uid,
    iat: now, nbf: now - 5, exp: now + 600,
    video: { room: 'sharika:' + room, roomJoin: true, canPublish: publish, canSubscribe: true,
      canPublishData: true, ...(publish ? { canPublishSources: ['microphone'] } : {}),
      ...(owner ? { roomAdmin: true } : {}) }
  };
  const data = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify(claims));
  const key = await crypto.subtle.importKey('raw', enc.encode(env.LIVEKIT_API_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return data + '.' + b64url(new Uint8Array(sign));
}

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  // Service-authenticated hosted-game session and wallet APIs are handled
  // before browser CORS/Firebase checks; the handler verifies its own bearer.
  if(path.startsWith('/internal/v1/hosted-games/'))
    return await handleHostedGameInternal({request,env,path});
  // This mode belongs to an independent Play Worker and D1, NEVER the shared
  // staging/production economy. Reject before identity, database or writes.
  if ((playVirtualOnly(env)||env.SHARIKA_PLAY_ISOLATED_DATA==='true') &&
      !playVirtualConfigured(env))
    return fail('play_virtual_only_not_configured',503);
  if (playVirtualOnly(env) && playVirtualRouteBlocked(path,url.search))
    return fail('play_virtual_only_feature_unavailable',403);
  // Mr. Mar WebSocket tickets are one-use Firebase-authenticated game launch tickets.
  // The Durable Object validates and consumes them before any wallet debit.
  if(path==='/api/v1/mrmar/ws')return await handleMrMarWebSocket(request,env);
  // Public invitation landing must load without a Firebase session.
  // No wallet or invite database write is performed on GET.
  const inviteLanding=handleInviteLanding(request,path,playVirtualOnly(env));
  if(inviteLanding)return inviteLanding;
  // Public deletion requests must remain usable after the app is uninstalled.
  const deletionLanding=await handlePublicAccountDeletion(request,env,path);
  if(deletionLanding)return deletionLanding;
  const privacyPage=handlePublicPrivacyPolicy(request,path);
  if(privacyPage)return privacyPage;
  const publicMedia=await servePublicMedia(request,env,path);
  if(publicMedia)return publicMedia;
  const coverPath=/^\/api\/v1\/rooms\/([0-9]{8})\/cover$/.exec(path);
  const themeImagePath=/^\/api\/v1\/rooms\/([0-9]{8})\/theme-image$/.exec(path);
  const avatarPath=/^\/api\/v1\/users\/([0-9]{8})\/avatar$/.exec(path);
  const profileCoverPath=/^\/api\/v1\/users\/([0-9]{8})\/cover-image$/.exec(path);
  const bannerImagePath=/^\/api\/v1\/banners\/([1-9][0-9]{0,8})\/image$/.exec(path);
  const galleryImagePath=/^\/api\/v1\/room-themes\/([1-9][0-9]{0,8})\/image$/.exec(path);
  const roomBannerImagePath=/^\/api\/v1\/room-banners\/([1-9][0-9]{0,8})\/image$/.exec(path);
  // Public image thumbnails support anonymous GET; edits remain authenticated.
  // all mutations continue through strict origin and Firebase checks.
  const cors = (coverPath || themeImagePath || avatarPath || profileCoverPath || bannerImagePath || galleryImagePath || roomBannerImagePath) && request.method==='GET'
    ? {'access-control-allow-origin':'*'} : corsFor(request, env);
  if (!cors) return fail('origin_forbidden', 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // The image is a public room-card asset; mutation is owner-authenticated
  // further below. No Firebase tokens or profile data are exposed here.
  if(coverPath && request.method==='GET') {
    if(!env.DB)return fail('database_unavailable',503,cors);
    const image=await env.DB.prepare(
      'SELECT mime,image_base64,version FROM sharika_room_covers WHERE room_id=?'
    ).bind(coverPath[1]).first();
    if(!image)return fail('room_cover_not_found',404,cors);
    const binary=atob(image.image_base64);
    const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public, max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  // HD room wallpaper is separate from the small card thumbnail, so a large
  // picture is not stretched into a blurry full-screen background.
  if(themeImagePath && request.method==='GET') {
    if(!env.DB)return fail('database_unavailable',503,cors);
    const image=await env.DB.prepare(
      'SELECT image_base64 FROM sharika_room_theme_images WHERE room_id=?'
    ).bind(themeImagePath[1]).first();
    if(!image)return fail('room_theme_image_not_found',404,cors);
    const bytes=Uint8Array.from(atob(image.image_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public, max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(avatarPath && request.method==='GET') {
    if(!env.DB)return fail('database_unavailable',503,cors);
    const image=await env.DB.prepare(
      'SELECT a.image_base64 FROM sharika_user_avatars a '+
      'JOIN sharika_users u ON u.auth_uid=a.auth_uid WHERE u.public_no=? AND u.status=?'
    ).bind(Number(avatarPath[1]),'active').first();
    if(!image)return fail('avatar_not_found',404,cors);
    const bytes=Uint8Array.from(atob(image.image_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public, max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(profileCoverPath && request.method==='GET') {
    if(!env.DB)return fail('database_unavailable',503,cors);
    const image=await env.DB.prepare(
      'SELECT c.image_base64 FROM sharika_user_cover_images c '+
      'JOIN sharika_users u ON u.auth_uid=c.auth_uid WHERE u.public_no=? AND u.status=?'
    ).bind(Number(profileCoverPath[1]),'active').first();
    if(!image)return fail('profile_cover_not_found',404,cors);
    const bytes=Uint8Array.from(atob(image.image_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public, max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(bannerImagePath && request.method==='GET') {
    if(!env.DB)return fail('database_unavailable',503,cors);
    const image=await env.DB.prepare(
      'SELECT image_base64 FROM sharika_banner_images WHERE banner_id=? AND image_bytes>0'
    ).bind(Number(bannerImagePath[1])).first();
    if(!image)return fail('banner_image_not_found',404,cors);
    const bytes=Uint8Array.from(atob(image.image_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public, max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(roomBannerImagePath && request.method==='GET'){
    if(!env.DB)return fail('database_unavailable',503,cors);
    let row;
    try{
      row=await env.DB.prepare(
        'SELECT image_base64 FROM sharika_room_banners WHERE id=? '+
        'AND active=1 AND image_bytes>0'
      ).bind(Number(roomBannerImagePath[1])).first();
    }catch(error){
      if(/no such table: sharika_room_banners/i.test(String(error)))
        return fail('room_banner_unavailable',404,cors);
      throw error;
    }
    if(!row)return fail('room_banner_not_found',404,cors);
    const bytes=Uint8Array.from(atob(row.image_base64),char=>char.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public,max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(galleryImagePath && request.method==='GET'){
    if(!env.DB)return fail('database_unavailable',503,cors);
    const art=await env.DB.prepare(
      'SELECT image_base64 FROM sharika_room_theme_catalog WHERE id=? AND image_bytes>0'
    ).bind(Number(galleryImagePath[1])).first();
    if(!art)return fail('room_theme_image_not_found',404,cors);
    const bytes=Uint8Array.from(atob(art.image_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','cache-control':'public,max-age=3600',
      'x-content-type-options':'nosniff',...cors
    }});
  }
  if(path==='/api/v1/room-themes'&&request.method==='GET'){
    if(!env.DB)return fail('database_unavailable',503,cors);
    const themes=await listRoomThemes(env.DB,url.origin,true);
    return reply({themes},200,cors);
  }
  if (path === '/health' && request.method === 'GET') {
    // A database-only diagnostic for staging. Authentication remains unavailable
    // until FIREBASE_PROJECT_ID is explicitly configured for protected endpoints.
    if (!env.DB) return fail('database_unavailable', 503, cors);
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      return reply({ ok: true,
        service: playVirtualOnly(env)?'sharika-cloudflare-play-virtual':'sharika-cloudflare-staging',
        environment: playVirtualOnly(env)?'play_virtual':'staging',
        auth_configured: !!env.FIREBASE_PROJECT_ID }, 200, cors);
    } catch (_) { return fail('database_unavailable', 503, cors); }
  }
  if (!env.DB || !env.FIREBASE_PROJECT_ID) return fail('not_configured', 503, cors);
  let actor;
  try { actor = await verifyFirebaseToken(request.headers.get('authorization'), env.FIREBASE_PROJECT_ID); }
  catch (_) { return fail('identity_provider_unavailable', 503, cors); }
  // The isolated Play closed-test Worker has a separate D1 and no cash
  // redemption. It may create a virtual test profile from a valid Firebase
  // email/password token before email verification. Other environments must
  // continue to require a verified email identity.
  if (!actor || (!actor.verified && !playVirtualConfigured(env)))
    return fail('not_authenticated', 401, cors);

  const uid = actor.uid;
  // Per-user edge throttling for sensitive state changes; safe read-only
  // requests and real-time SFU signaling are intentionally unaffected.
  try {
    if (!await allowSensitiveAction({ env, uid, path, method: request.method }))
      return fail('request_rate_limited', 429, cors);
  } catch (_) { return fail('rate_limiter_unavailable', 503, cors); }
  const parts = path.split('/').filter(Boolean);
  try {
    if(path.startsWith('/api/v1/center/')){
      await assertActive(env.DB,uid);
      return await handlePrivateCenter({request,path,db:env.DB,uid,reply,fail,cors,env});
    }
    if(path==='/api/v1/opening/next')return await handleOpeningApp({
      request,env,uid,path,cors,reply,fail
    });
    if(path==='/api/v1/bonds/rewards'&&request.method==='GET'){
      const active=await env.DB.prepare("SELECT 1 AS ok FROM sharika_users WHERE auth_uid=? AND status='active'")
        .bind(uid).first();
      if(!active)return fail('profile_unavailable',403,cors);
      return reply(await readCpRewardBoard(env.DB),200,cors);
    }
    if(path.startsWith('/api/v1/bonds'))return await handleBondApp({
      request,env,uid,path,cors,reply,fail,ctx
    });
    if(path==='/api/v1/cosmetics'||path.startsWith('/api/v1/cosmetics/')){
      await assertActive(env.DB,uid);
      const result=await handleCosmeticApp({
        request,db:env.DB,env,ctx,uid,path,readBody,reply,fail,cors
      });
      if(result)return result;
      return fail('cosmetic_route_not_found',404,cors);
    }
    if(path==='/api/v1/profile-layout'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      return reply(await readPublishedProfileLayouts(env.DB),200,cors);
    }
    if(path==='/api/v1/game-catalog'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      const catalog=await readGameCatalog(env.DB);
      const published=(await env.DB.prepare("SELECT id FROM sharika_center_publishing WHERE kind='game' AND published=1").all()).results||[];
      const visibleIds=new Set(published.map(item=>item.id));
      return reply({games:catalog.filter(game=>visibleIds.has(game.id))},200,cors);
    }
    if(path==='/api/v1/royal-slots/state'||path==='/api/v1/royal-slots/spin'){
      await assertActive(env.DB,uid);
      if(playVirtualOnly(env)||!(await centerPublished(env.DB,'game','royal-slots'))||
        !(await gameAcceptsBets(env.DB,'royal-slots')))
        return fail('game_disabled',403,cors);
      return await handleRoyalSlots({request,db:env.DB,uid,
        action:path.endsWith('/spin')?'spin':'state',reply,fail,cors});
    }
    if(path==='/api/v1/royal-ace/state'||path==='/api/v1/royal-ace/spin'){
      await assertActive(env.DB,uid);
      // No automatic Play Store exposure: virtual-only routing and admin flag are independent gates.
      if(playVirtualOnly(env)||!(await centerPublished(env.DB,'game','royal-ace'))||
        !(await gameAcceptsBets(env.DB,'royal-ace')))
        return fail('game_disabled',403,cors);
      return await handleRoyalAce({request,db:env.DB,uid,
        action:path.endsWith('/spin')?'spin':'state',reply,fail,cors});
    }
    if(path==='/api/v1/cleopatra/state'||path==='/api/v1/cleopatra/spin'){
      await assertActive(env.DB,uid);
      if(playVirtualOnly(env)||!(await centerPublished(env.DB,'game','cleopatra'))||
        !(await gameAcceptsBets(env.DB,'cleopatra')))
        return fail('game_disabled',403,cors);
      return await handleCleopatra({request,db:env.DB,uid,
        action:path.endsWith('/spin')?'spin':'state',reply,fail,cors});
    }
    if(path==='/api/v1/events'||/^\/api\/v1\/events\/[1-9]\d*\/ranking$/.test(path)){
      if(!await centerPublished(env.DB,'module','events'))return fail('event_hidden',403,cors);
      return await handleEventApp({
      request,env,uid,path,cors,reply,fail
      });
    }
    if(path==='/api/v1/role-applications')return await handleRoleApplicationApp({
      request,env,uid,path,cors,reply,fail
    });
    if(path.startsWith('/api/v1/play-billing/')){
      await assertActive(env.DB,uid);
      return await handlePlayBillingApp({request,env,uid,path,cors,reply,fail,readBody});
    }
    if(path==='/api/v1/notifications'||path.startsWith('/api/v1/notifications/'))
      return await handleNotificationApp({request,env,uid,path,cors,reply,fail});
    if(path==='/api/v1/room-party/announcements'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      if(!env.VOICE_ROOMS)return fail('packet_feed_unavailable',503,cors);
      return reply(await env.VOICE_ROOMS.getByName(
        'sharika:room-party:global:staging').roomPartyGlobalList(),200,cors);
    }
    if (path==='/api/v1/admin/account-deletion-requests') return await handleAdminAccountDeletion({
      request,env,uid,path,cors,reply,fail
    });
    // Staging-only, explicit Super Admin opt-in for audited virtual coin packets.
    if(path==='/api/v1/admin/coin-envelope'){
      if(env.SHARIKA_COINS_CASH_REDEEMABLE!=='false'||playVirtualOnly(env))
        return fail('coin_packet_not_available',403,cors);
      await assertActive(env.DB,uid);
      const admin=await env.DB.prepare(
        "SELECT role FROM sharika_admin_roles WHERE auth_uid=? AND role='super'"
      ).bind(uid).first();
      if(!admin)return fail('admin_permission_denied',403,cors);
      if(request.method==='GET'){
        const settings=await env.DB.prepare(
          'SELECT enabled,max_amount,max_recipients,updated_at '+
          'FROM sharika_coin_packet_settings WHERE id=1'
        ).first();
        const summary=await env.DB.prepare(
          "SELECT COUNT(*) AS packets,COALESCE(SUM(total_coins),0) AS total_coins,"+
          "COALESCE(SUM(remaining_coins),0) AS outstanding_coins "+
          "FROM sharika_coin_packets"
        ).first();
        return reply({settings,summary,staging_only:true},200,cors);
      }
      if(request.method!=='POST')return fail('method_not_allowed',405,cors);
      const body=await readBody(request);
      if(typeof body.enabled!=='boolean'||
         !Number.isSafeInteger(body.max_amount)||body.max_amount<500||
         body.max_amount>1000000||
         !Number.isSafeInteger(body.max_recipients)||body.max_recipients<1||
         body.max_recipients>20)
        return fail('invalid_coin_packet_settings',400,cors);
      await env.DB.batch([
        env.DB.prepare("UPDATE sharika_coin_packet_settings SET enabled=?,"+
          "max_amount=?,max_recipients=?,updated_at=datetime('now') WHERE id=1")
          .bind(body.enabled?1:0,body.max_amount,body.max_recipients),
        env.DB.prepare('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)')
          .bind(uid,'coin_envelope_settings',JSON.stringify(body))
      ]);
      return reply({saved:true,enabled:body.enabled,staging_only:true},200,cors);
    }
    // Private Center routes must be dispatched before the generic Admin API.
    // The Admin Panel uses /api/v1/admin/private-center/*; Android uses
    // /api/v1/center/*. Both are authenticated here and rechecked as Super Admin
    // inside handlePrivateCenter for every admin operation.
    if(path.startsWith('/api/v1/admin/private-center/')){
      const centerPath=path.replace('/api/v1/admin/private-center/','/api/v1/center/admin/');
      return await handlePrivateCenter({request,path:centerPath,db:env.DB,uid,reply,fail,cors,env});
    }
    if(path.startsWith('/api/v1/center/'))
      return await handlePrivateCenter({request,path,db:env.DB,uid,reply,fail,cors,env});
    if (path.startsWith('/api/v1/admin/')) return await handleAdminOperation({
      request, env, uid, path, cors, reply, fail, ctx
    });
    if (path==='/api/v1/invites'||path==='/api/v1/invites/redeem'||
        path==='/api/v1/invites/device'||
        path==='/api/v1/invites/rankings'||path==='/api/v1/invites/withdrawals')
      return await handleInviteApp({
      request, env, uid, path, cors, reply, fail
    });
    if(path==='/api/v1/lucky-box' || path==='/api/v1/lucky-box/open'){
      await assertActive(env.DB,uid);
      return await handleLuckyBoxApp({request,db:env.DB,uid,path,readBody,reply,fail,cors});
    }
    if(path==='/api/v1/me/room-theme-shop' && request.method==='GET'){
      await assertActive(env.DB,uid);
      const [themes,owned]=await Promise.all([
        listRoomThemes(env.DB,url.origin,true),
        env.DB.prepare("SELECT theme_key FROM sharika_theme_purchases WHERE auth_uid=?").bind(uid).all()
      ]);
      return reply({themes:themes.map(item=>({...item,price:vipThemePrice(item.id)})),
        owned:owned.results.map(row=>row.theme_key),photo_price:100000},200,cors);
    }
    if (path==='/api/v1/daily' || path==='/api/v1/daily/check-in' ||
        path==='/api/v1/daily/tasks/claim') return await handleDailyApp({
      request, env, uid, path, cors, reply, fail, ctx
    });
    if(path==='/api/v1/premium'||path==='/api/v1/premium/purchase'||
       path==='/api/v1/premium/daily/claim')return await handlePremiumApp({
      request,env,uid,path,cors,reply,fail,ctx
    });
    if(path.startsWith('/api/v1/clubs/')){
      // Club currency/rewards are non-redeemable and isolated in Play D1.
      // Never serve Play users from staging or a cash-redeemable database.
      if(playVirtualOnly(env)&&!playVirtualConfigured(env))
        return fail('club_environment_unavailable',403,cors);
      await assertActive(env.DB,uid);
      return await handleClub({request,env,uid,path,cors,reply,fail});
    }
    if (path.startsWith('/api/v1/family')) return await handleFamilyApp({
      request, env, uid, path, cors, reply, fail, ctx
    });
    if (path.startsWith('/api/v1/agency')) return await handleAgencyApp({
      request,env,uid,path,cors,reply,fail
    });
    if (path.startsWith('/api/v1/sellers')) return await handleSellerApp({
      request, env, uid, path, cors, reply, fail, ctx
    });
    // Authenticated presence is independent of microphone permission. This
    // allows the admin panel to count listeners as well as speakers.
    if (path === '/api/v1/presence/heartbeat' && request.method === 'POST') {
      await assertActive(env.DB,uid);
      if(!env.VOICE_ROOMS)return fail('presence_unavailable',503,cors);
      const body=await readBody(request);
      const roomId=body.room_id==null ? null : body.room_id;
      if(roomId!==null) {
        if(typeof roomId!=='string'||!PUBLIC_ID.test(roomId))
          return fail('invalid_presence_room',400,cors);
        const {member}=await roomAndMember(env.DB,roomId,uid);
        if(!member)return fail('join_room_first',403,cors);
      }
      const coordinator=roomPresence(env);
      await coordinator.presenceTouch(uid,roomId);
      // Activity accounting is best-effort: reporting must never prevent a
      // verified listener from keeping voice-room presence alive.
      if(!playVirtualOnly(env)){
        try{await recordAgencyRoomActivity(env.DB,uid,roomId);}
        catch(error){console.warn('agency_activity_write_failed',String(error));}
      }
      return reply({ok:true,window_seconds:90},200,cors);
    }
    if(path === '/api/v1/me/avatar' && request.method==='PUT') {
      const user=await assertActive(env.DB,uid);
      const len=Number(request.headers.get('content-length')||0);
      if(len>125000)return fail('avatar_too_large',413,cors);
      const raw=await request.text();
      if(raw.length>125000)return fail('avatar_too_large',413,cors);
      let body;
      try{body=JSON.parse(raw||'{}');}catch(_){return fail('invalid_avatar',400,cors);}
      if(!body||typeof body!=='object'||Array.isArray(body)||
         typeof body.image_data!=='string'||!body.image_data.startsWith('data:image/jpeg;base64,'))
        return fail('invalid_avatar',400,cors);
      const imageBase64=body.image_data.slice('data:image/jpeg;base64,'.length);
      if(imageBase64.length<16||imageBase64.length>120000||
         !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64))
        return fail('invalid_avatar',400,cors);
      let binary;
      try{binary=atob(imageBase64);}catch(_){return fail('invalid_avatar',400,cors);}
      if(binary.length<32||binary.length>90000||
         binary.charCodeAt(0)!==255||binary.charCodeAt(1)!==216||
         binary.charCodeAt(2)!==255||
         binary.charCodeAt(binary.length-2)!==255||
         binary.charCodeAt(binary.length-1)!==217)
        return fail('invalid_avatar',400,cors);
      // Commit the image and its profile URL together. If either write fails,
      // D1 rolls back the batch, so users do not get an uploaded-but-unsaved photo.
      const picPrefix=url.origin+'/api/v1/users/'+publicId(user.public_no)+'/avatar?v=';
      const writes=await env.DB.batch([
        env.DB.prepare(
          'INSERT INTO sharika_user_avatars(auth_uid,mime,image_base64,image_bytes) '+
          "VALUES(?,'image/jpeg',?,?) ON CONFLICT(auth_uid) DO UPDATE SET "+
          'image_base64=excluded.image_base64,image_bytes=excluded.image_bytes,'+
          "version=MIN(sharika_user_avatars.version+1,1000000000),updated_at=datetime('now') "+
          "WHERE sharika_user_avatars.updated_at<=datetime('now','-20 seconds')"
        ).bind(uid,imageBase64,binary.length),
        env.DB.prepare(
          "UPDATE sharika_users SET pic=? || "+
          "(SELECT CAST(version AS TEXT) FROM sharika_user_avatars WHERE auth_uid=?),"+
          "updated_at=datetime('now') WHERE auth_uid=? AND status='active'"
        ).bind(picPrefix,uid,uid)
      ]);
      if(!writes[0]?.meta?.changes)return fail('avatar_rate_limited',429,cors);
      if(!writes[1]?.meta?.changes)return fail('profile_unavailable',409,cors);
      return reply(showProfile(await me(env.DB,uid)),200,cors);
    }
    if(path==='/api/v1/me/cover-image' && request.method==='PUT') {
      const user=await assertActive(env.DB,uid);
      if(Number(request.headers.get('content-length')||0)>125000)
        return fail('cover_too_large',413,cors);
      const raw=await request.text();
      if(raw.length>125000)return fail('cover_too_large',413,cors);
      let body;
      try{body=JSON.parse(raw||'{}');}catch(_){return fail('invalid_cover',400,cors);}
      if(!body||typeof body!=='object'||Array.isArray(body)||
         typeof body.image_data!=='string'||!body.image_data.startsWith('data:image/jpeg;base64,'))
        return fail('invalid_cover',400,cors);
      const imageBase64=body.image_data.slice('data:image/jpeg;base64,'.length);
      if(imageBase64.length<16||imageBase64.length>120000||
         !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64))return fail('invalid_cover',400,cors);
      let binary;
      try{binary=atob(imageBase64);}catch(_){return fail('invalid_cover',400,cors);}
      if(binary.length<32||binary.length>90000||binary.charCodeAt(0)!==255||
         binary.charCodeAt(1)!==216||binary.charCodeAt(2)!==255||
         binary.charCodeAt(binary.length-2)!==255||binary.charCodeAt(binary.length-1)!==217)
        return fail('invalid_cover',400,cors);
      const coverPrefix=url.origin+'/api/v1/users/'+publicId(user.public_no)+'/cover-image?v=';
      const writes=await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO sharika_user_cover_images(auth_uid,mime,image_base64,image_bytes) "+
          "VALUES(?,'image/jpeg',?,?) ON CONFLICT(auth_uid) DO UPDATE SET "+
          'image_base64=excluded.image_base64,image_bytes=excluded.image_bytes,'+
          "version=MIN(sharika_user_cover_images.version+1,1000000000),updated_at=datetime('now') "+
          "WHERE sharika_user_cover_images.updated_at<=datetime('now','-20 seconds')"
        ).bind(uid,imageBase64,binary.length),
        env.DB.prepare(
          "UPDATE sharika_users SET cover=? || "+
          "(SELECT CAST(version AS TEXT) FROM sharika_user_cover_images WHERE auth_uid=?),"+
          "updated_at=datetime('now') WHERE auth_uid=? AND status='active'"
        ).bind(coverPrefix,uid,uid)
      ]);
      if(!writes[0]?.meta?.changes)return fail('cover_rate_limited',429,cors);
      if(!writes[1]?.meta?.changes)return fail('profile_unavailable',409,cors);
      return reply(showProfile(await me(env.DB,uid)),200,cors);
    }
    if(path==='/api/v1/room-banners'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      const country=String(url.searchParams.get('country')||'').trim().toUpperCase();
      // Room-country display may differ from the viewer's manually selected
      // profile country. Never expose a country-restricted Event to outsiders.
      const viewer=await env.DB.prepare(
        "SELECT country FROM sharika_users WHERE auth_uid=? AND status='active'"
      ).bind(uid).first();
      return reply({banners:await listRoomBanners(env.DB,url.origin,country,viewer?.country)},200,cors);
    }
    if(path==='/api/v1/banners' && request.method==='GET') {
      await assertActive(env.DB,uid);
      return reply({banners:await listPublicBanners(env.DB,url.origin)},200,cors);
    }
    // SHARIKA_ASSISTANT_PRIVATE_ROOM_20261117
    // Only the authenticated Firebase principal can read their own room.
    // No client-supplied owner ID or room ID is accepted.
    if(path==='/api/v1/me/room' && request.method==='GET'){
      await assertActive(env.DB,uid);
      const room=await env.DB.prepare(
        'SELECT id,name,seat_count,theme,created_at FROM sharika_rooms WHERE owner_id=? LIMIT 1'
      ).bind(uid).first();
      return reply({room:room?{
        id:room.id,
        name:room.name,
        seat_count:Number(room.seat_count)||0,
        theme:room.theme||'mid',
        created_at:room.created_at||null
      }:null},200,cors);
    }
    if (path === '/api/v1/me/location') {
      await assertActive(env.DB,uid);
      return handleLocation({request,db:env.DB,uid,readBody,reply,fail,cors});
    }
    if (path === '/api/v1/me') {
      if (request.method === 'GET') {
        const user = await me(env.DB, uid);
        if(!user)return fail('profile_not_found',404,cors);
        schedulePublicProfileSync(env,user,ctx);
        const special=await activeSpecial(env.DB,uid);
        return reply({...showProfile(user),...svipAppearance(user,
          await readEquipped(env.DB,uid),await readSvipLevel(env.DB,uid)),
          special_id:special?.special_id||null,
          display_id:special?.special_id||publicId(user.public_no),
          special_frame:special?.frame||null},200,cors);
      }
      if (request.method === 'POST') {
        const already = await me(env.DB, uid);
        if (already) return fail('profile_exists', 409, cors);
        const body = await readBody(request);
        const name = txt(body.name, 80);
        const age = ageFromDate(body.birthdate);
        if (!name || age === null) return fail('invalid_profile', 400, cors);
        const country = txt(body.country, 16);
        const pic = txt(body.pic, 2048) || null;
        // A referral may only be attributed at initial account registration.
        const virtualOnly=playVirtualOnly(env);
        const referral=virtualOnly?{inviter:null}:await resolveInviter({
          db:env.DB,uid,inviteCode:body.invite_code,fail,cors
        });
        if(referral.error)return referral.error;
        const rules=virtualOnly?null:await readInviteRules(env.DB);
        const deviceDigest=virtualOnly?null:await inviteDeviceDigest(request,env);
        const device=virtualOnly?{eligible:false,statements:[]}:await inviteDeviceBinding(env.DB,uid,deviceDigest);
        const inviterDevice=referral.inviter?await env.DB.prepare('SELECT device_digest,invite_eligible '+
          'FROM sharika_invite_devices WHERE user_uid=?').bind(referral.inviter.auth_uid).first():null;
        const verifiedReferral=!!(referral.inviter&&device.eligible&&
          inviterDevice?.invite_eligible===1&&inviterDevice.device_digest!==deviceDigest);
        const welcomeCoins=signupCoins(verifiedReferral,...(virtualOnly?[]:[rules]));
        // Both Workers reserve through the same staging-backed identity
        // registry. Never fall back to isolated MAX(public_no)+1 allocation:
        // that gave two distinct Firebase identities the same displayed ID.
        let globalPublicNo;
        try {
          globalPublicNo = await reserveGlobalPublicNo(env.SHARIKA_ID_DB,uid,
            virtualOnly?'play_virtual':'staging');
        } catch (error) {
          console.error(JSON.stringify({event:'public_id_reservation_failed',
            reason:error instanceof Error?error.message:'unknown'}));
          return fail('public_id_registry_unavailable',503,cors);
        }
        const registration=[
          env.DB.prepare(`INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,country,pic,coins)
            VALUES(?,?,?,?,?,?,?,?)`)
            .bind(globalPublicNo,uid,name,body.birthdate,age<18?1:0,country,pic,welcomeCoins),
          env.DB.prepare(`INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
            VALUES(?,'coins',?,?,?,?)`)
            .bind(uid,welcomeCoins,welcomeCoins,verifiedReferral?'signup_invited':'signup_welcome','signup:'+uid)
        ];
        if(verifiedReferral)registration.push(...signupReferralStatements({
          db:env.DB,uid,inviterUid:referral.inviter.auth_uid,rules
        }));
        registration.push(...device.statements);
        await env.DB.batch(registration);
        const registered=await me(env.DB,uid);
        await schedulePublicProfileSync(env,registered,null);
        return reply({...showProfile(registered),
          invite_eligible:device.eligible,
          invite_bonused:verifiedReferral,
          invite_ineligible_reason:referral.inviter&&!verifiedReferral?
            (device.reason||'inviter_device_not_verified'):null},201,cors);
      }
      if (request.method === 'PATCH') {
        await assertActive(env.DB, uid);
        const body = await readBody(request);
        if (body.birthdate !== undefined || body.coins !== undefined || body.status !== undefined || body.diamonds !== undefined || body.public_no !== undefined || body.auth_uid !== undefined) return fail('protected_field', 403, cors);
        // Cosmetics now require verified inventory; old APKs cannot unlock any
        // style by patching the public profile fields directly.
        if(['frame_style','entry_style','medal_style','name_tag_style'].some(k=>body[k]!==undefined))
          return fail('cosmetic_purchase_or_grant_required',403,cors);
        if (body.country !== undefined) {
          const current = await me(env.DB,uid);
          if (txt(body.country,16).toUpperCase() !== String(current?.country||'').trim().toUpperCase())
            return fail('use_location_settings',409,cors);
        }
        const changes = {};
        for (const [key, limit] of Object.entries({ name: 80, pic: 2048, cover: 2048, bio: 500 })) {
          if (body[key] !== undefined) changes[key] = txt(body[key], limit) || (key === 'name' ? null : '');
        }
        if (body.frame_style !== undefined) {
          if (typeof body.frame_style !== 'string' || !PROFILE_FRAMES.has(body.frame_style))
            return fail('invalid_frame_style', 400, cors);
          changes.frame_style = body.frame_style;
        }
        if (body.entry_style !== undefined) {
          if (typeof body.entry_style !== 'string' || !PROFILE_ENTRIES.has(body.entry_style))
            return fail('invalid_entry_style', 400, cors);
          changes.entry_style = body.entry_style;
        }
        if (body.medal_style !== undefined) {
          if (typeof body.medal_style !== 'string' || !PROFILE_MEDALS.has(body.medal_style))
            return fail('invalid_medal_style', 400, cors);
          changes.medal_style = body.medal_style;
        }
        if (body.name_tag_style !== undefined) {
          if (typeof body.name_tag_style !== 'string' || !PROFILE_NAME_TAGS.has(body.name_tag_style))
            return fail('invalid_name_tag_style', 400, cors);
          changes.name_tag_style = body.name_tag_style;
        }
        if (!Object.keys(changes).length || changes.name === null) return fail('invalid_profile', 400, cors);
        const keys = Object.keys(changes);
        await env.DB.prepare('UPDATE sharika_users SET ' + keys.map(x => x + '=?').join(',') + `,updated_at=datetime('now') WHERE auth_uid=?`)
          .bind(...keys.map(k => changes[k]), uid).run();
        const current=await me(env.DB,uid);
        await schedulePublicProfileSync(env,current,null);
        const special=await activeSpecial(env.DB,uid);
        return reply({...showProfile(current),...await readEquipped(env.DB,uid),
          special_id:special?.special_id||null,
          display_id:special?.special_id||publicId(current.public_no),
          special_frame:special?.frame||null},200,cors);
      }
    }
    if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'users' && PUBLIC_OR_SPECIAL_ID.test(parts[3] || '') &&
        parts.length === 4 && request.method === 'GET') {
      await assertActive(env.DB, uid);
      const user = await env.DB.prepare('SELECT u.* FROM sharika_users u '+
        'LEFT JOIN sharika_special_ids s ON s.auth_uid=u.auth_uid '+
        "WHERE u.public_no=? OR (s.special_id=? AND (s.expires_at IS NULL OR s.expires_at>datetime('now'))) LIMIT 1")
        .bind(Number(parts[3]),parts[3]).first();
      // Fallback to shared public-only directory when this user's ID belongs
      // to another isolated Sharika environment (Play vs private APK).
      if(!user && PUBLIC_ID.test(parts[3])) {
        try {
          const global=await findGlobalPublicProfile(env.SHARIKA_ID_DB,parts[3]);
          if(global)return reply(global,200,cors);
        }catch(error){
          console.warn('public_directory_lookup_unavailable',
            error instanceof Error?error.message:'unknown');
          return fail('public_directory_unavailable',503,cors);
        }
      }
      const special=user?await activeSpecial(env.DB,user.auth_uid):null;
      const family=user?await env.DB.prepare(
        'SELECT f.id,f.name,f.status,m.role FROM sharika_family_members m '+
        'JOIN sharika_families f ON f.id=m.family_id WHERE m.user_uid=? LIMIT 1'
      ).bind(user.auth_uid).first():null;
      const club=user && (!playVirtualOnly(env)||playVirtualConfigured(env))?
        await env.DB.prepare("SELECT c.id,c.medal,c.exp FROM sharika_club_members m JOIN sharika_clubs c ON c.id=m.club WHERE m.uid=? AND c.status='active'").bind(user.auth_uid).first():null;
      const memberPresence=user?await profilePresence(env,user.auth_uid):{online:false,room_id:null};
      const [activeBD,activeSeller,activeHost]=user?await Promise.all([
        env.DB.prepare('SELECT 1 AS active FROM sharika_bd_agents WHERE bd_uid=? AND active=1')
          .bind(user.auth_uid).first(),
        env.DB.prepare('SELECT 1 AS active FROM sharika_coin_sellers WHERE seller_uid=? AND active=1')
          .bind(user.auth_uid).first(),
        env.DB.prepare('SELECT 1 AS active FROM sharika_agency_hosts WHERE host_uid=? AND active=1')
          .bind(user.auth_uid).first()
      ]):[null,null,null];
      return user ? reply({ id: publicId(user.public_no), name: user.name, pic: user.pic, cover:user.cover,country: user.country,
        club,bd_active:!!activeBD,seller_active:!!activeSeller,host_active:!!activeHost,
        presence:memberPresence,
        family:family?{id:family.id,name:family.name,status:family.status,role:family.role}:null,
        special_id:special?.special_id||null,display_id:special?.special_id||publicId(user.public_no),
        special_frame:special?.frame||null,
        wealth_level: user.wealth_level, charm_level: user.charm_level,
        frame_style: user.frame_style || '', entry_style: user.entry_style || '',
        medal_style: user.medal_style || '', name_tag_style: user.name_tag_style || '',
        ...svipAppearance(user,await readEquipped(env.DB,user.auth_uid),
          await readSvipLevel(env.DB,user.auth_uid)) }, 200, cors)
        : fail('not_found', 404, cors);
    }
    if(parts.length===5 && parts[0]==='api' && parts[1]==='v1' &&
       parts[2]==='users' && PUBLIC_OR_SPECIAL_ID.test(parts[3]) &&
       parts[4]==='showcase' && request.method==='GET'){
      await assertActive(env.DB,uid);
      const section=url.searchParams.get('section')||'';
      const rawOffset=url.searchParams.get('offset')||'0';
      if(!/^(0|[1-9][0-9]{0,4})$/.test(rawOffset))return fail('invalid_offset',400,cors);
      const target=await env.DB.prepare('SELECT u.auth_uid FROM sharika_users u '+
        'LEFT JOIN sharika_special_ids s ON s.auth_uid=u.auth_uid '+
        "WHERE u.status='active' AND (u.public_no=? OR (s.special_id=? AND "+
        "(s.expires_at IS NULL OR s.expires_at>datetime('now')))) LIMIT 1"
      ).bind(Number(parts[3]),parts[3]).first();
      if(!target)return fail('user_not_found',404,cors);
      const result=await readPublicShowcase(env.DB,target.auth_uid,section,Number(rawOffset));
      return result?reply(result,200,cors):fail('invalid_showcase_section',400,cors);
    }
    // Real follow graph. Identity always comes from the verified Firebase token.
    if (path === '/api/v1/follows' && request.method === 'GET') {
      await assertActive(env.DB, uid);
      const following=await env.DB.prepare(
        'SELECT u.public_no,u.name,u.pic,'+activeSpecialSelect('u')+','+
        publicAppearanceSelect()+','+
        'EXISTS(SELECT 1 FROM sharika_follows x WHERE x.follower_uid=u.auth_uid '+
        'AND x.followed_uid=?) AS follows_me FROM sharika_follows f '+
        'JOIN sharika_users u ON u.auth_uid=f.followed_uid '+
        "WHERE f.follower_uid=? AND u.status='active' ORDER BY f.created_at DESC LIMIT 100"
      ).bind(uid,uid).all();
      const followers=await env.DB.prepare(
        'SELECT u.public_no,u.name,u.pic,'+activeSpecialSelect('u')+','+
        publicAppearanceSelect()+' FROM sharika_follows f '+
        'JOIN sharika_users u ON u.auth_uid=f.follower_uid '+
        "WHERE f.followed_uid=? AND u.status='active' ORDER BY f.created_at DESC LIMIT 100"
      ).bind(uid).all();
      const showFollow=u=>({...u,public_id:publicId(u.public_no),
        display_id:u.special_id||publicId(u.public_no),public_no:undefined,
        ...svipAppearance(u,{
          frame_style:u.equipped_frame_style??u.frame_style??'',
          medal_style:u.equipped_medal_style??u.medal_style??'',
          name_tag_style:u.equipped_name_tag_style??u.name_tag_style??''})});
      return reply({following:(following.results||[]).map(showFollow),
        followers:(followers.results||[]).map(showFollow)},200,cors);
    }
    if(parts.length===5 && parts[0]==='api' && parts[1]==='v1' &&
       parts[2]==='users' && PUBLIC_OR_SPECIAL_ID.test(parts[3]) && parts[4]==='follow') {
      await assertActive(env.DB,uid);
      const target=await env.DB.prepare(
        'SELECT u.auth_uid,u.public_no,u.name,u.status FROM sharika_users u '+
        'LEFT JOIN sharika_special_ids s ON s.auth_uid=u.auth_uid '+
        "WHERE u.public_no=? OR (s.special_id=? AND (s.expires_at IS NULL OR s.expires_at>datetime('now'))) LIMIT 1"
      ).bind(Number(parts[3]),parts[3]).first();
      if(!target||target.status!=='active')return fail('user_not_found',404,cors);
      if(target.auth_uid===uid)return fail('cannot_follow_self',400,cors);
      if(request.method==='PUT') {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO sharika_follows(follower_uid,followed_uid) VALUES(?,?)'
        ).bind(uid,target.auth_uid).run();
      } else if(request.method==='DELETE') {
        await env.DB.prepare(
          'DELETE FROM sharika_follows WHERE follower_uid=? AND followed_uid=?'
        ).bind(uid,target.auth_uid).run();
      } else if(request.method!=='GET')return fail('method_not_allowed',405,cors);
      const relations=await env.DB.prepare(
        'SELECT follower_uid,followed_uid FROM sharika_follows '+
        'WHERE (follower_uid=? AND followed_uid=?) OR (follower_uid=? AND followed_uid=?)'
      ).bind(uid,target.auth_uid,target.auth_uid,uid).all();
      const follow=(relations.results||[]);
      const following=follow.some(r=>r.follower_uid===uid);
      const follows_me=follow.some(r=>r.follower_uid===target.auth_uid);
      return reply({public_id:publicId(target.public_no),name:target.name,
        following,follows_me,mutual:following&&follows_me},200,cors);
    }
    if(path==='/api/v1/messages' && request.method==='GET') {
      await assertActive(env.DB,uid);
      const rows=await env.DB.prepare(
        'SELECT m.id,m.body,m.created_at,u.auth_uid AS other_uid,u.public_no,u.name,u.pic,'+
        activeSpecialSelect('u')+','+publicAppearanceSelect()+' '+
        'FROM sharika_private_messages m JOIN sharika_users u ON u.auth_uid='+
        'CASE WHEN m.sender_uid=? THEN m.recipient_uid ELSE m.sender_uid END '+
        'WHERE m.sender_uid=? OR m.recipient_uid=? ORDER BY m.id DESC LIMIT 200'
      ).bind(uid,uid,uid).all();
      const seen=new Set(),conversations=[];
      for(const item of rows.results||[]) {
        const other=publicId(item.public_no);
        if(seen.has(other))continue;
        seen.add(other);
        conversations.push({public_id:other,display_id:item.special_id||other,
          special_id:item.special_id||null,name:item.name,
          last_body:item.body,last_at:item.created_at,pic:item.pic||null,
          unread_count:0,other_uid:item.other_uid,
          ...svipAppearance(item,{
            frame_style:item.equipped_frame_style??item.frame_style??'',
            medal_style:item.equipped_medal_style??item.medal_style??'',
            name_tag_style:item.equipped_name_tag_style??item.name_tag_style??''})});
        if(conversations.length>=100)break;
      }
      const unread=await env.DB.prepare(
        'SELECT sender_uid AS other_uid,COUNT(*) AS n FROM sharika_private_messages m '+
        'WHERE recipient_uid=? AND id>COALESCE((SELECT last_read_id FROM sharika_message_reads '+
        'WHERE auth_uid=? AND other_uid=m.sender_uid),0) GROUP BY sender_uid'
      ).bind(uid,uid).all();
      const bySender=new Map((unread.results||[]).map(r=>[r.other_uid,Number(r.n)||0]));
      let unreadTotal=0;
      for(const record of unread.results||[])unreadTotal+=Number(record.n)||0;
      for(const entry of conversations){
        entry.unread_count=bySender.get(entry.other_uid)||0;
        delete entry.other_uid;
      }
      return reply({conversations,unread_total:unreadTotal},200,cors);
    }
    const messagePath=/^\/api\/v1\/messages\/([0-9]{4,8})(\/block)?$/.exec(path);
    if(messagePath) {
      await assertActive(env.DB,uid);
      const target=await env.DB.prepare(
        'SELECT u.auth_uid,u.public_no,u.name,u.status,'+activeSpecialSelect('u')+' '+
        'FROM sharika_users u LEFT JOIN sharika_special_ids s ON s.auth_uid=u.auth_uid '+
        "WHERE u.public_no=? OR (s.special_id=? AND (s.expires_at IS NULL OR s.expires_at>datetime('now'))) LIMIT 1"
      ).bind(Number(messagePath[1]),messagePath[1]).first();
      if(!target||target.status!=='active')return fail('user_not_found',404,cors);
      if(target.auth_uid===uid)return fail('cannot_message_self',400,cors);
      if(messagePath[2]){
        if(request.method==='PUT'){
          await env.DB.prepare(
            'INSERT OR IGNORE INTO sharika_private_message_blocks(blocker_uid,blocked_uid) VALUES(?,?)'
          ).bind(uid,target.auth_uid).run();
        }else if(request.method==='DELETE'){
          await env.DB.prepare(
            'DELETE FROM sharika_private_message_blocks WHERE blocker_uid=? AND blocked_uid=?'
          ).bind(uid,target.auth_uid).run();
        }else return fail('method_not_allowed',405,cors);
        return reply({blocked_by_me:request.method==='PUT'},200,cors);
      }
      const pairBlocks='(blocker_uid=? AND blocked_uid=?) OR (blocker_uid=? AND blocked_uid=?)';
      const pair=[uid,target.auth_uid,target.auth_uid,uid];
      const readBlocks=()=>env.DB.prepare(
        'SELECT blocker_uid FROM sharika_private_message_blocks WHERE '+pairBlocks
      ).bind(...pair).all();
      const relations=await env.DB.prepare(
        'SELECT follower_uid FROM sharika_follows '+
        'WHERE (follower_uid=? AND followed_uid=?) OR (follower_uid=? AND followed_uid=?)'
      ).bind(uid,target.auth_uid,target.auth_uid,uid).all();
      const mutual=(relations.results||[]).length===2;
      if(request.method==='GET'){
        const blocks=(await readBlocks()).results||[];
        const result=await env.DB.prepare(
          'SELECT id,sender_uid,body,created_at FROM sharika_private_messages '+
          'WHERE (sender_uid=? AND recipient_uid=?) OR (sender_uid=? AND recipient_uid=?) '+
          'ORDER BY id DESC LIMIT 100'
        ).bind(uid,target.auth_uid,target.auth_uid,uid).all();
        const mostRecent=(result.results||[]).filter(m=>m.sender_uid===target.auth_uid)
          .reduce((max,m)=>Math.max(max,Number(m.id)||0),0);
        if(mostRecent)await env.DB.prepare(
          'INSERT INTO sharika_message_reads(auth_uid,other_uid,last_read_id) VALUES(?,?,?) '+
          'ON CONFLICT(auth_uid,other_uid) DO UPDATE SET '+
          'last_read_id=MAX(last_read_id,excluded.last_read_id),updated_at=datetime(\'now\')'
        ).bind(uid,target.auth_uid,mostRecent).run();
        return reply({user:{public_id:publicId(target.public_no),
          display_id:target.special_id||publicId(target.public_no),name:target.name},
          mutual,can_message:mutual&&blocks.length===0,
          blocked_by_me:blocks.some(row=>row.blocker_uid===uid),
          messages:(result.results||[]).reverse().map(m=>({
            id:m.id,from_me:m.sender_uid===uid,body:m.body,created_at:m.created_at
          }))},200,cors);
      }
      if(request.method==='POST') {
        if((await readBlocks()).results?.length)return fail('private_message_unavailable',403,cors);
        if(!mutual)return fail('mutual_follow_required',403,cors);
        const payload=await readBody(request);
        const message=typeof payload.body==='string'?payload.body.trim():'';
        const requestId=typeof payload.request_id==='string'?payload.request_id.trim():'';
        if(message.length<1||message.length>1000||
           !/^[a-zA-Z0-9:_-]{12,80}$/.test(requestId))
          return fail('invalid_private_message',400,cors);
        const existing=await env.DB.prepare(
          'SELECT id,body,created_at FROM sharika_private_messages WHERE request_id=? '+
          'AND sender_uid=? AND recipient_uid=?'
        ).bind(requestId,uid,target.auth_uid).first();
        if(existing)return reply({message:existing,duplicate:true},200,cors);
        const rate=await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM sharika_private_messages WHERE sender_uid=? "+
          "AND created_at>=datetime('now','-1 minute')"
        ).bind(uid).first();
        if(Number(rate?.n||0)>=15)return fail('message_rate_limited',429,cors);
        // Evaluate both directions in the write so a concurrent block wins
        // even if the sender's earlier permission read already completed.
        const inserted=await env.DB.prepare(
          'INSERT OR IGNORE INTO sharika_private_messages(sender_uid,recipient_uid,body,request_id) '+
          'SELECT ?,?,?,? WHERE NOT EXISTS ('+
          'SELECT 1 FROM sharika_private_message_blocks WHERE '+pairBlocks+')'
        ).bind(uid,target.auth_uid,message,requestId,...pair).run();
        const saved=await env.DB.prepare(
          'SELECT id,body,created_at FROM sharika_private_messages '+
          'WHERE request_id=? AND sender_uid=? AND recipient_uid=?'
        ).bind(requestId,uid,target.auth_uid).first();
        if(!saved){
          if((await readBlocks()).results?.length)return fail('private_message_unavailable',403,cors);
          return fail('message_request_conflict',409,cors);
        }
        if(inserted.meta?.changes===0)return reply({message:saved,duplicate:true},200,cors);
        // New messages remain in Messages; background alerts use type=message.
        // An unavailable push credential must never prevent the verified message.
        await pushMessage(env,{recipientUid:target.auth_uid,senderUid:uid,
          senderName:(await env.DB.prepare('SELECT name FROM sharika_users WHERE auth_uid=?')
            .bind(uid).first())?.name||'Sharika member',body:message,messageId:saved.id});
        return reply({message:saved},201,cors);
      }
      return fail('method_not_allowed',405,cors);
    }

    // Verified user-to-support chat; never reads another user's conversation.
    if (path === '/api/v1/support/messages') {
      await assertActive(env.DB, uid);
      if (request.method === 'GET') {
        const rows=await env.DB.prepare(
          'SELECT id,sender_role,body,created_at FROM sharika_support_messages '+
          'WHERE user_id=? ORDER BY id DESC LIMIT 100'
        ).bind(uid).all();
        return reply({messages:(rows.results||[]).reverse()},200,cors);
      }
      if (request.method === 'POST') {
        const payload=await readBody(request);
        const message=typeof payload.body==='string'?payload.body.trim():'';
        const requestId=typeof payload.request_id==='string'?payload.request_id.trim():'';
        if(message.length<1||message.length>1000||
            !/^[a-zA-Z0-9:_-]{12,80}$/.test(requestId))
          return fail('invalid_support_message',400,cors);
        const existing=await env.DB.prepare(
          'SELECT id,sender_role,body,created_at FROM sharika_support_messages '+
          'WHERE request_id=? AND user_id=? AND sender_uid=?'
        ).bind(requestId,uid,uid).first();
        if(existing)return reply({message:existing,duplicate:true},200,cors);
        const recent=await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM sharika_support_messages WHERE sender_uid=? "+
          "AND sender_role='user' AND created_at>=datetime('now','-1 minute')"
        ).bind(uid).first();
        if(Number(recent?.n||0)>=6)return fail('support_rate_limited',429,cors);
        await env.DB.prepare(
          "INSERT OR IGNORE INTO sharika_support_messages(user_id,sender_uid,sender_role,body,request_id) "+
          "VALUES(?,?,'user',?,?)"
        ).bind(uid,uid,message,requestId).run();
        const saved=await env.DB.prepare(
          'SELECT id,sender_role,body,created_at FROM sharika_support_messages '+
          'WHERE request_id=? AND user_id=? AND sender_uid=?'
        ).bind(requestId,uid,uid).first();
        if(!saved)return fail('support_request_conflict',409,cors);
        return reply({message:saved},201,cors);
      }
      return fail('method_not_allowed',405,cors);
    }
    // The three uploaded original games have independent, synchronized rounds.
    // Reuse the authenticated user's existing virtual-coin wallet and D1 ledger.
    if(parts[0]==='api'&&parts[1]==='v1'&&parts[2]==='original-games'){
      await assertActive(env.DB,uid);
      if(parts.length===3&&request.method==='GET'){
        const candidates=['sovera-food','sovera-gaddy','night-food','fruit-royale','food-deluxe','greedy-classic','greedybaby','arabnations','b45','crashrocket','kurdistanbridge','mrmar','luckywheel','lucky77','roulette','teenpatti','geyzargreedy','kurdishwolf','blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures','oceanhunter'];
        const allowed=[];
        for(const game of candidates)if(await centerPublished(env.DB,'game',game))allowed.push(game);
        return reply({games:allowed,virtual_coins_only:true},200,cors);
      }
      if(parts.length===5){
        const completionRoute=(parts[3]==='b45'&&['state','pick'].includes(parts[4]))||
          (parts[3]==='crashrocket'&&['state','cashout'].includes(parts[4]))||
          (parts[3]==='oceanhunter'&&['hit','expire'].includes(parts[4]));
        if(!completionRoute&&!await centerPublished(env.DB,'game',parts[3]))
          return fail('game_hidden',403,cors);
        if(parts[4]==='bet'&&!(await gameAcceptsBets(env.DB,parts[3])))
          return fail('game_disabled',403,cors);
        if((parts[4]==='spin'||parts[4]==='shot')&&!(await gameAcceptsBets(env.DB,parts[3])))
          return fail('game_disabled',403,cors);
        if(parts[3]==='fruit-royale')
          return await handleFruitRoyaleRequest({request,db:env.DB,uid,
            action:parts[4],reply,fail,cors});
        if(parts[3]==='greedy-classic')
          return await handleGreedyClassicRequest({request,db:env.DB,uid,
            action:parts[4],reply,fail,cors});
        if(parts[3]==='greedybaby'){
          if(playVirtualOnly(env)||env.SHARIKA_COINS_CASH_REDEEMABLE!=='false')
            return fail('game_not_eligible',403,cors);
          return await handleGreedyBaby({request,db:env.DB,uid,action:parts[4],reply,fail,cors});
        }
        if(parts[3]==='food-deluxe')
          return await handleFoodDeluxe({request,db:env.DB,uid,
            action:parts[4],reply,fail,cors});
        if(parts[3]==='sovera-gaddy')
          return await handleSoveraGaddy({request,db:env.DB,uid,
            action:parts[4],reply,fail,cors});
        if(parts[3]==='b45')
          return await handleRecoveredB45Request({request,db:env.DB,uid,action:parts[4],reply,fail,cors});
        if(parts[3]==='crashrocket')
          return await handleRecoveredCrashRocketRequest({request,db:env.DB,uid,action:parts[4],reply,fail,cors});
        if(parts[3]==='oceanhunter')
          return await handleRecoveredOceanHunterRequest({request,db:env.DB,uid,action:parts[4],reply,fail,cors});
        if(['arabnations','luckywheel','lucky77','roulette','teenpatti','geyzargreedy','kurdishwolf'].includes(parts[3]))
          return await handleRecoveredOriginalGameRequest({request,db:env.DB,uid,game:parts[3],
            action:parts[4],reply,fail,cors});
        if(['blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures'].includes(parts[3]))
          return await handleRecoveredOriginalSlotRequest({request,db:env.DB,uid,game:parts[3],
            action:parts[4],reply,fail,cors});
        if(parts[3]==='kurdistanbridge')
          return await handleKurdistanBridgeRequest({request,db:env.DB,uid,action:parts[4],reply,fail,cors});
        // Recovered Monkey Greedy has a distinct ruleset and a D1-backed
        // hosted-session adapter. The legacy greedy-classic handler uses a
        // different item/chip contract, so never route the recovered product
        // into that handler as a compatibility fallback. Keep the product
        // unavailable until the authenticated wallet gateway and client
        // contract are mounted together in staging.
        if(parts[3]==='greedy') {
          if(!await centerPublished(env.DB,'game','greedy'))
            return fail('game_hidden',403,cors);
          return fail('monkey_greedy_adapter_pending',423,cors);
        }
        if(parts[3]==='mrmar')
          return fail('wallet_adapter_pending',423,cors);
        return await handleOriginalGameRequest({request,db:env.DB,uid,game:parts[3],
          action:parts[4],reply,fail,cors});
      }
      return fail('original_game_route_not_found',404,cors);
    }
    if(parts[0]==='api'&&parts[1]==='v1'&&parts[2]==='greedy-wheel'){
      await assertActive(env.DB,uid);
      if(parts.length===4){
        if(!await centerPublished(env.DB,'game','greedy-wheel'))
          return fail('game_hidden',403,cors);
        if(parts[3]==='bet'&&!(await gameAcceptsBets(env.DB,'greedy-wheel')))
          return fail('game_disabled',403,cors);
        return await handleGreedyRequest({request,db:env.DB,uid,
          action:parts[3],reply,fail,cors});
      }
      return fail('greedy_route_not_found',404,cors);
    }
    // Authenticated UTC-synchronized virtual-coin games. The D1 migration
    // owns the atomic debit/payout triggers and exactly-once settlement.
    if (parts[0]==='api'&&parts[1]==='v1'&&parts[2]==='games') {
      await assertActive(env.DB,uid);
      if(parts.length===3&&request.method==='GET'){
        const allowed=[];
        for(const game of ['food-wheel','jackpot-fruit'])
          if(await centerPublished(env.DB,'game',game))allowed.push(game);
        return reply({games:allowed,round_ms:40000,virtual_coins_only:true},200,cors);
      }
      if(parts.length===5){
        if(!await centerPublished(env.DB,'game',parts[3]))
          return fail('game_hidden',403,cors);
        if(parts[4]==='bet'&&!(await gameAcceptsBets(env.DB,parts[3])))
          return fail('game_disabled',403,cors);
        return await handleGameRequest({request,db:env.DB,uid,game:parts[3],
          action:parts[4],reply,fail,cors});
      }
      return fail('game_route_not_found',404,cors);
    }
    if(path==='/api/v1/rankings/rewards'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      if(!await centerPublished(env.DB,'ranking','weekly'))return fail('ranking_hidden',403,cors);
      const result=await readRankingRewardPreview(env.DB,url.searchParams.get('kind'));
      return result?reply(result,200,cors):fail('invalid_ranking_kind',400,cors);
    }
    if (path === '/api/v1/rankings' && request.method === 'GET') {
      await assertActive(env.DB,uid);
      const requestedKind=url.searchParams.get('kind')||'rich';
      if(!['lucky','rich','charm','room','recharge','noble','games','cp','bd','agency','host'].includes(requestedKind))
        return fail('invalid_ranking_filter',400,cors);
      if(!await centerPublished(env.DB,'ranking',requestedKind))return fail('ranking_hidden',403,cors);
      const period=url.searchParams.get('period')||'weekly';
      const kind=url.searchParams.get('kind')||'rich';
      const weekOffset=url.searchParams.get('week_offset');
      const newKind=['cp','bd','agency','host'].includes(kind);
      if(newKind&&weekOffset!==null)return fail('invalid_ranking_filter',400,cors);
      const result=newKind?await readCenterRankings(env.DB,period,kind):
        await readGiftRankings(env.DB,period,kind,
          weekOffset===null?0:weekOffset==='1'?1:NaN);
      return result?reply(result,200,cors):fail('invalid_ranking_filter',400,cors);
    }
    if(path==='/api/v1/top-announcements' && request.method==='GET'){
      const viewer=await assertActive(env.DB,uid);
      const adult=!playVirtualOnly(env) && !viewer.minor && ageFromDate(viewer.birthdate)>=18;
      const lucky=adult && env.SHARIKA_LUCKY_GIFTS_ENABLED==='true' && nonRedeemableLuckyEconomy(env);
      const threshold=Number(env.SHARIKA_LARGE_RECHARGE_COINS);
      const minRecharge=Number.isSafeInteger(threshold)&&threshold>0?threshold:50000000;
      const feed=await env.DB.prepare(
        "SELECT a.id,a.kind,a.label,a.amount,u.name,u.pic AS avatar FROM sharika_top_announcements a "+
        "JOIN sharika_users u ON u.auth_uid=a.sender_uid WHERE u.status='active' "+
        "AND a.created_at>=unixepoch()-15 AND (a.kind<>'recharge' OR a.amount>=?) "+
        "AND (a.kind<>'lucky' OR ?=1) AND (a.kind<>'game' OR ?=1) ORDER BY a.id DESC LIMIT 30"
      ).bind(minRecharge,lucky?1:0,adult?1:0).all();
      return reply({events:feed.results||[]},200,cors);
    }
    if (path === '/api/v1/gifts' && request.method === 'GET') {
      const viewer = await assertActive(env.DB, uid);
      const luckyAllowed = !playVirtualOnly(env) && env.SHARIKA_LUCKY_GIFTS_ENABLED === 'true' &&
        nonRedeemableLuckyEconomy(env) && !viewer.minor && ageFromDate(viewer.birthdate) >= 18;
      const result = await env.DB.prepare(
        'SELECT id,name,emoji,tab,price_coins,image_url,animation_url,audio_url,gift_group ' +
        'FROM sharika_gifts WHERE active=1 AND (tab IN (0,1) OR (tab=2 AND ?=1)) ORDER BY id LIMIT 500'
      ).bind(luckyAllowed ? 1 : 0).all();
      return reply({ gifts:result.results || [], lucky_enabled:luckyAllowed,
        lucky_odds:luckyAllowed ? LUCKY_ODDS.map(x=>({
          multiplier:x.multiplier,probability_percent:x.weight/100
        })) : [],read_only:true }, 200, cors);
    }
    if(path==='/api/v1/music-library'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      if(!env.VOICE_ROOMS)return fail('music_library_unavailable',503,cors);
      return reply(await env.VOICE_ROOMS.getByName(MUSIC_LIBRARY_OBJECT)
        .musicLibraryList(false),200,cors);
    }
    if (path === '/api/v1/wallet' && request.method === 'GET') {
      await assertActive(env.DB, uid);
      if(!playVirtualOnly(env)){
        await settleDueBets(env.DB,uid);
        await settleOriginalDueBets(env.DB);
        await settleRecoveredOriginalDueBets(env.DB);
        await settleFoodDueBets(env.DB);
        if(await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sharika_greedybaby_bets'").first())
          await settleGreedyBabyDueBets(env.DB);
        await settleGreedyDueBets(env.DB);
        await settleGreedyClassicDueBets(env.DB);
        await settleFruitDueBets(env.DB);
      }
      const user = await me(env.DB,uid);
      const rows = await env.DB.prepare(`SELECT id,currency,delta,balance_after,reason,created_at
        FROM sharika_wallet_ledger WHERE auth_uid=? ORDER BY id DESC LIMIT 40`).bind(uid).all();
      return reply({ coins: user.coins, diamonds: user.diamonds, xp: user.xp, ledger: rows.results || [] }, 200, cors);
    }
    // Exchange terms are quoted by the server and editable only by Super
    // Admin. The new policy defaults to 100:40 even on older staging schemas.
    if(path==='/api/v1/wallet/exchange-rate'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      return reply(respondRate(await readExchangeRate(env.DB)),200,cors);
    }
    // A D1 batch atomically moves diamonds to coins and writes immutable
    // ledger entries. Replays return the ORIGINAL coins, even after rate edits.
    if (path === '/api/v1/wallet/exchange' && request.method === 'POST') {
      const user=await assertActive(env.DB,uid);
      if(user.minor)return fail('exchange_adult_only',403,cors);
      const body=await readBody(request);
      const diamonds=body.diamonds;
      const requestId=typeof body.request_id==='string'?body.request_id.trim():'';
      if(!Number.isSafeInteger(diamonds)||diamonds<1||diamonds>MAX_DIAMONDS||
        !/^[a-zA-Z0-9:_-]{12,80}$/.test(requestId))
        return fail('invalid_exchange',400,cors);
      const txid='exchange:'+requestId;
      const prior=await env.DB.prepare(
        "SELECT id,delta FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='diamonds' AND request_id=? AND reason='diamond_exchange'"
      ).bind(uid,txid).first();
      if(prior){
        if(Number(prior.delta)!==-diamonds)return fail('idempotency_conflict',409,cors);
        const receipt=await env.DB.prepare(
          "SELECT delta FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id=? AND reason='diamond_exchange'"
        ).bind(uid,txid).first();
        if(!receipt||!Number.isSafeInteger(Number(receipt.delta))||Number(receipt.delta)<=0)
          throw Error('exchange_receipt_incomplete');
        const saved=await me(env.DB,uid);
        return reply({coins:saved.coins,diamonds:saved.diamonds,
          spent_diamonds:diamonds,credited_coins:Number(receipt.delta),duplicate:true},200,cors);
      }
      const rate=await readExchangeRate(env.DB);
      if(body.exchange_rate_revision!==undefined&&
         (!Number.isSafeInteger(body.exchange_rate_revision)||
          body.exchange_rate_revision!==rate.revision))
        return fail('exchange_rate_changed',409,cors);
      // Older APKs have no rate revision. Once admins edit the rate, they
      // must upgrade rather than accept a different rate silently.
      if(rate.revision>1&&body.exchange_rate_revision===undefined)
        return fail('exchange_rate_refresh_required',409,cors);
      const coins=exchangeCredit(diamonds,rate);
      if(coins===null)return fail('invalid_exchange',400,cors);
      if(user.diamonds<diamonds)return fail('insufficient_diamonds',409,cors);
      if(user.coins>1000000000000-coins)return fail('coin_balance_limit',409,cors);
      const coinChange="UPDATE sharika_users SET coins=CASE WHEN status='active' "+
        "AND coins+?<=1000000000000 "+
        (rate.persisted?"AND (SELECT revision FROM sharika_exchange_rate WHERE id=1)=? ":"")+
        "THEN coins+? ELSE -1 END,updated_at=datetime('now') WHERE auth_uid=?";
      const creditArgs=rate.persisted?[coins,rate.revision,coins,uid]:[coins,coins,uid];
      try{
        await env.DB.batch([
          env.DB.prepare("UPDATE sharika_users SET diamonds=CASE WHEN status='active' AND diamonds>=? THEN diamonds-? ELSE -1 END,updated_at=datetime('now') WHERE auth_uid=?")
            .bind(diamonds,diamonds,uid),
          env.DB.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
            "VALUES(?,'diamonds',?,(SELECT diamonds FROM sharika_users WHERE auth_uid=?),'diamond_exchange',?)")
            .bind(uid,-diamonds,uid,txid),
          env.DB.prepare(coinChange).bind(...creditArgs),
          env.DB.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
            "VALUES(?,'coins',?,(SELECT coins FROM sharika_users WHERE auth_uid=?),'diamond_exchange',?)")
            .bind(uid,coins,uid,txid)
        ]);
      }catch(error){
        if(rate.persisted&&/CHECK constraint/i.test(String(error?.message||error)))
          return fail('exchange_rate_changed_or_balance_insufficient',409,cors);
        throw error;
      }
      const updated=await me(env.DB,uid);
      return reply({coins:updated.coins,diamonds:updated.diamonds,
        spent_diamonds:diamonds,credited_coins:coins,duplicate:false,
        exchange_rate_revision:rate.revision},200,cors);
    }
    if(coverPath && request.method==='PUT') {
      await assertActive(env.DB,uid);
      const roomId=coverPath[1];
      const room=await env.DB.prepare('SELECT * FROM sharika_rooms WHERE id=?')
        .bind(roomId).first();
      if(!room)return fail('room_not_found',404,cors);
      if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
      const contentLength=Number(request.headers.get('content-length')||0);
      if(contentLength>320100)return fail('room_cover_too_large',413,cors);
      const raw=await request.text();
      if(raw.length>320100)return fail('room_cover_too_large',413,cors);
      let body;
      try{body=JSON.parse(raw||'{}');}catch(_){return fail('invalid_room_cover',400,cors);}
      if(!body||typeof body!=='object'||Array.isArray(body)||
         typeof body.image_data!=='string'||!body.image_data.startsWith('data:image/jpeg;base64,'))
        return fail('invalid_room_cover',400,cors);
      const imageBase64=body.image_data.slice('data:image/jpeg;base64,'.length);
      if(imageBase64.length<16||imageBase64.length>320000||
         !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64))
        return fail('invalid_room_cover',400,cors);
      let binary;
      try{binary=atob(imageBase64);}catch(_){return fail('invalid_room_cover',400,cors);}
      if(binary.length<32||binary.length>240000||
         binary.charCodeAt(0)!==255||binary.charCodeAt(1)!==216||
         binary.charCodeAt(2)!==255||
         binary.charCodeAt(binary.length-2)!==255||
         binary.charCodeAt(binary.length-1)!==217)
        return fail('invalid_room_cover',400,cors);
      const saved=await env.DB.prepare(
        'INSERT INTO sharika_room_covers(room_id,mime,image_base64,image_bytes) '+
        "VALUES(?,'image/jpeg',?,?) ON CONFLICT(room_id) DO UPDATE SET "+
        'image_base64=excluded.image_base64,image_bytes=excluded.image_bytes,'+
        "version=MIN(sharika_room_covers.version+1,1000000000),updated_at=datetime('now') "+
        "WHERE sharika_room_covers.updated_at<=datetime('now','-20 seconds')"
      ).bind(roomId,imageBase64,binary.length).run();
      if(!saved.meta?.changes)return fail('room_cover_rate_limited',429,cors);
      const row=await env.DB.prepare(
        'SELECT version,image_bytes FROM sharika_room_covers WHERE room_id=?'
      ).bind(roomId).first();
      return reply({room_id:roomId,cover_url:url.origin+path+'?v='+row.version,
        cover_version:row.version,image_bytes:row.image_bytes},200,cors);
    }
    if(themeImagePath && request.method==='PUT') {
      await assertActive(env.DB,uid);
      const roomId=themeImagePath[1];
      const room=await env.DB.prepare('SELECT owner_id FROM sharika_rooms WHERE id=?')
        .bind(roomId).first();
      if(!room)return fail('room_not_found',404,cors);
      if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
      const contentLength=Number(request.headers.get('content-length')||0);
      if(contentLength>620000)return fail('room_theme_image_too_large',413,cors);
      const raw=await request.text();
      if(raw.length>620000)return fail('room_theme_image_too_large',413,cors);
      let body;
      try{body=JSON.parse(raw||'{}');}catch(_){return fail('invalid_room_theme_image',400,cors);}
      if(!body||typeof body!=='object'||Array.isArray(body)||
         typeof body.image_data!=='string'||!body.image_data.startsWith('data:image/jpeg;base64,'))
        return fail('invalid_room_theme_image',400,cors);
      const imageBase64=body.image_data.slice('data:image/jpeg;base64,'.length);
      if(imageBase64.length<16||imageBase64.length>600000||
         !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64))
        return fail('invalid_room_theme_image',400,cors);
      let binary;
      try{binary=atob(imageBase64);}catch(_){return fail('invalid_room_theme_image',400,cors);}
      if(binary.length<32||binary.length>450000||
         binary.charCodeAt(0)!==255||binary.charCodeAt(1)!==216||
         binary.charCodeAt(2)!==255||
         binary.charCodeAt(binary.length-2)!==255||
         binary.charCodeAt(binary.length-1)!==217)
        return fail('invalid_room_theme_image',400,cors);
      if(body.confirm_price!==100000)return fail('theme_purchase_confirmation_required',409,cors);
      const photoKey=await galleryPhotoKey(binary);
      const writeImage= env.DB.prepare(
        'INSERT INTO sharika_room_theme_images(room_id,mime,image_base64,image_bytes) '+
        "VALUES(?,'image/jpeg',?,?) ON CONFLICT(room_id) DO UPDATE SET "+
        'image_base64=excluded.image_base64,image_bytes=excluded.image_bytes,'+
        "version=MIN(sharika_room_theme_images.version+1,1000000000),updated_at=datetime('now') "+
        "WHERE sharika_room_theme_images.updated_at<=datetime('now','-20 seconds')"
      ).bind(roomId,imageBase64,binary.length);
      // A retry of identical artwork may reapply it. Only a successful image write
      // (or that very same image already present) can authorize a debit.
      const matches='EXISTS(SELECT 1 FROM sharika_room_theme_images WHERE room_id=? AND image_base64=?)';
      const [, , applied]=await env.DB.batch([
        writeImage,
        env.DB.prepare('INSERT INTO sharika_theme_purchases(auth_uid,theme_key,price) SELECT ?,?,100000 WHERE '+matches+
          ' ON CONFLICT(auth_uid,theme_key) DO NOTHING').bind(uid,photoKey,roomId,imageBase64),
        env.DB.prepare("UPDATE sharika_rooms SET theme='photo' WHERE id=? AND owner_id=? AND "+matches)
          .bind(roomId,uid,roomId,imageBase64)
      ]);
      if(!applied.meta?.changes)return fail('room_theme_image_rate_limited',429,cors);
      const row=await env.DB.prepare(
        'SELECT version,image_bytes FROM sharika_room_theme_images WHERE room_id=?'
      ).bind(roomId).first();
      return reply({room_id:roomId,
        theme_background_url:url.origin+path+'?v='+row.version,
        theme_version:row.version,image_bytes:row.image_bytes},200,cors);
    }
    if(path==='/api/v1/rooms/search'&&request.method==='GET'){
      await assertActive(env.DB,uid);
      const result=await searchVerifiedRooms(env.DB,url.searchParams.get('q'));
      return result?reply(result,200,cors):fail('invalid_room_search',400,cors);
    }
    if (path === '/api/v1/rooms') {
      const viewer=await assertActive(env.DB, uid);
      if (request.method === 'GET') {
        // Query the most active verified room IDs *before* the feed limit.
        // A busy, older room must not disappear behind 100 newly created rooms.
        const viewerCountry=String(viewer.country||'').trim().toUpperCase()||'ZZ';
        let online={};
        if(env.VOICE_ROOMS){
          try{online=await roomPresence(env).presenceRoomCounts();}
          catch(error){console.warn('room_presence_unavailable',error?.message);}
        }
        const liveRoomIds=Object.entries(online||{})
          .filter(([id,count])=>/^[0-9]{8}$/.test(id)&&Number(count)>0)
          .sort((a,b)=>Number(b[1])-Number(a[1]))
          .slice(0,100).map(([id])=>id);
        const liveClause=liveRoomIds.length
          ? 'r.id IN ('+liveRoomIds.map(()=>'?').join(',')+')' : '0';
        const rows=await env.DB.prepare(
          'SELECT r.*,COALESCE(al.locked,0) AS access_locked,c.version AS cover_version,u.country AS owner_country,u.public_no AS owner_public_no,'+activeSpecialSelect('u')+' FROM sharika_rooms r '+
          'LEFT JOIN sharika_room_access_locks al ON al.room_id=r.id '+
          'LEFT JOIN sharika_room_covers c ON c.room_id=r.id '+
          'LEFT JOIN sharika_users u ON u.auth_uid=r.owner_id '+
          'ORDER BY CASE WHEN '+liveClause+' THEN 0 ELSE 1 END, '+
          'CASE WHEN UPPER(TRIM(u.country))=? THEN 0 ELSE 1 END, '+
          'r.created_at DESC LIMIT 250'
        ).bind(...liveRoomIds,viewerCountry).all();
        const listed=(rows.results||[]).map(({owner_public_no,...r})=>({
          ...r,room_display_id:owner_public_no?publicId(owner_public_no):null,
          owner_display_id:owner_public_no?publicId(owner_public_no):r.id,
          cover_url:r.cover_version?url.origin+'/api/v1/rooms/'+r.id+
            '/cover?v='+r.cover_version:null,
          online_count:Math.max(0,Number(online?.[r.id])||0)
        }));
        const homeFirst=row=>String(row.owner_country||'').trim().toUpperCase()===viewerCountry?1:0;
        listed.sort((a,b)=>b.online_count-a.online_count ||
          homeFirst(b)-homeFirst(a) ||
          String(b.created_at||'').localeCompare(String(a.created_at||'')) ||
          String(a.id).localeCompare(String(b.id)));
        let countryNotice='';
        try {
          const settings=await env.DB.prepare(
            'SELECT country_code,pinned_room_id,notice FROM sharika_country_settings'
          ).all();
          const byCountry=new Map((settings.results||[]).map(row=>[row.country_code,row]));
          countryNotice=String(byCountry.get(viewerCountry)?.notice||'').slice(0,280);
          for(const room of listed){
            const code=String(room.owner_country||'').trim().toUpperCase();
            room.country_pinned=!!byCountry.get(code)?.pinned_room_id &&
              String(room.id)===String(byCountry.get(code).pinned_room_id);
          }
        } catch(error) {
          // Older staging D1 databases still serve rooms before migration 0107.
          console.warn('country_settings_unavailable',error?.message);
        }
        return reply({rooms:listed.slice(0,100),country_notice:countryNotice},200,cors);
      }
      if (request.method === 'POST') {
        const prior = await env.DB.prepare('SELECT * FROM sharika_rooms WHERE owner_id=?').bind(uid).first();
        if (prior) return reply({...prior,room_display_id:publicId(viewer.public_no)}, 200, cors);
        const data = await readBody(request);
        const name = txt(data.name, 100);
        if (!name) return fail('invalid_room_name', 400, cors);
        const seatCount = Number.isInteger(data.seat_count) && data.seat_count >= 1 && data.seat_count <= 20 ? data.seat_count : 12;
        // Legacy Play room IDs are deliberately NOT rewritten during the UID
        // migration: their messages, gift history, and membership reference
        // the old room ID. A different user may later receive the matching
        // canonical public number, so the room namespace must be independent.
        let roomId = publicId(viewer.public_no);
        const takenRoom=await env.DB.prepare('SELECT id FROM sharika_rooms WHERE id=?')
          .bind(roomId).first();
        if(takenRoom){
          const nextRoom=await env.DB.prepare(
            'SELECT COALESCE(MAX(CAST(id AS INTEGER)),10000000)+1 AS next_no FROM sharika_rooms'
          ).first();
          const available=Number(nextRoom?.next_no);
          if(!Number.isSafeInteger(available)||available>99999999||available<10000001)
            return fail('room_id_unavailable',409,cors);
          roomId=publicId(available);
        }
        await env.DB.batch([
          env.DB.prepare('INSERT INTO sharika_rooms(id,owner_id,name,emoji,theme,seat_count) VALUES(?,?,?,?,?,?)')
            .bind(roomId, uid, name, txt(data.emoji, 16) || '🎙️', txt(data.theme, 32) || 'mid', seatCount),
          env.DB.prepare(`INSERT INTO sharika_room_members(room_id,user_id,role) VALUES(?,?,'owner')`)
            .bind(roomId, uid),
        ]);
        return reply({...await env.DB.prepare('SELECT * FROM sharika_rooms WHERE id=?').bind(roomId).first(),
          room_display_id:publicId(viewer.public_no)},201,cors);
      }
    }
    // Room settings are owned by the verified room owner, never the browser's
    // self-declared "owner" flag. Save name and seat count in shared D1.
    if (parts.length === 4 && parts[0] === 'api' && parts[1] === 'v1' &&
        parts[2] === 'rooms' && PUBLIC_ID.test(parts[3]) && request.method === 'PATCH') {
      await assertActive(env.DB, uid);
      const roomId=parts[3];
      const room=await env.DB.prepare('SELECT * FROM sharika_rooms WHERE id=?').bind(roomId).first();
      if(!room)return fail('room_not_found',404,cors);
      if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
      const body=await readBody(request);
      const name=body.name===undefined ? room.name : txt(body.name,100);
      const seatCount=body.seat_count===undefined ? room.seat_count : body.seat_count;
      const theme=body.theme===undefined ? (room.theme||'mid') : body.theme;
      const catalogId=roomThemeId(theme);
      const catalogValid=catalogId!==null&&(
        theme===room.theme || await validateCatalogTheme(env.DB,catalogId));
      const seatFrame=body.seat_frame_style===undefined
        ? (room.seat_frame_style||'grad') : body.seat_frame_style;
      if(!name || !Number.isInteger(seatCount) || seatCount<4 || seatCount>20 ||
         !(ROOM_THEMES.has(theme)||catalogValid) || !ROOM_SEAT_FRAMES.has(seatFrame))
        return fail('invalid_room_settings',400,cors);
      if(theme==='photo'){
        const photo=await env.DB.prepare(
          'SELECT version FROM sharika_room_theme_images WHERE room_id=?'
        ).bind(roomId).first();
        // Previously saved photo themes may have used the room-card cover.
        if(!photo?.version){
          const legacy=await env.DB.prepare(
            'SELECT version FROM sharika_room_covers WHERE room_id=?'
          ).bind(roomId).first();
          if(!legacy?.version||room.theme!=='photo')
            return fail('room_theme_photo_missing',409,cors);
        }
      }
      if(catalogId!==null && theme!==room.theme){
        if(Object.keys(body).some(k=>!['theme','confirm_price'].includes(k)))return fail('apply_theme_separately',400,cors);
        const price=vipThemePrice(catalogId);
        if(body.confirm_price!==price){
          const owned=await env.DB.prepare('SELECT 1 FROM sharika_theme_purchases WHERE auth_uid=? AND theme_key=?').bind(uid,theme).first();
          if(!owned)return fail('theme_purchase_confirmation_required',409,cors);
        }
        await env.DB.batch([buyTheme(env.DB,uid,theme,price),
          env.DB.prepare('UPDATE sharika_rooms SET theme=? WHERE id=? AND owner_id=?').bind(theme,roomId,uid)]);
        return reply({room:{...room,theme}},200,cors);
      }
      const updated=await env.DB.prepare(
        'UPDATE sharika_rooms SET name=?,seat_count=?,theme=?,seat_frame_style=? WHERE id=? AND owner_id=? '+
        'AND NOT EXISTS (SELECT 1 FROM sharika_room_members WHERE room_id=? AND seat_no>?)'
      ).bind(name,seatCount,theme,seatFrame,roomId,uid,roomId,seatCount).run();
      if(!updated.meta?.changes)return fail('seats_occupied_above_new_limit',409,cors);
      if(env.VOICE_ROOMS)await env.VOICE_ROOMS.getByName('sharika:'+roomId)
        .dropSeatLocksAbove(seatCount);
      return reply({room:await env.DB.prepare('SELECT * FROM sharika_rooms WHERE id=?')
        .bind(roomId).first()},200,cors);
    }
    if (parts.length >= 5 && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'rooms' && PUBLIC_ID.test(parts[3])) {
      await assertActive(env.DB, uid);
      const roomId = parts[3];
      const action = parts[4];
      const { room, member } = await roomAndMember(env.DB, roomId, uid);
      // Reference-room metadata is descriptive, not an admission policy.
      // Gender or other identity-based entry restrictions are deliberately
      // NOT inferred from a cosmetic room tag.
      if(parts.length===5&&action==='details'&&['GET','PUT'].includes(request.method)){
        if(!member)return fail('join_room_first',403,cors);
        if(request.method==='GET'){
          const row=await env.DB.prepare(
            'SELECT introduction,tag,updated_at FROM sharika_room_details WHERE room_id=?'
          ).bind(roomId).first();
          return reply({room_id:roomId,introduction:row?.introduction||'',
            tag:row?.tag||'general',updated_at:row?.updated_at||null,
            tag_is_access_policy:false},200,cors);
        }
        if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
        const value=await readBody(request);
        if(!value||typeof value!=='object'||Array.isArray(value)||
           Object.keys(value).some(k=>!['introduction','tag'].includes(k))||
           Object.keys(value).length===0||
           (value.introduction!==undefined&&
             (typeof value.introduction!=='string'||value.introduction.length>300))||
           (value.tag!==undefined&&
             !['general','music','chat','friends','games'].includes(value.tag)))
          return fail('invalid_room_details',400,cors);
        const before=await env.DB.prepare(
          'SELECT introduction,tag FROM sharika_room_details WHERE room_id=?'
        ).bind(roomId).first();
        const introduction=value.introduction===undefined
          ?before?.introduction||'':value.introduction.trim();
        const tag=value.tag||before?.tag||'general';
        await env.DB.prepare(
          "INSERT INTO sharika_room_details(room_id,introduction,tag) VALUES(?,?,?) "+
          "ON CONFLICT(room_id) DO UPDATE SET introduction=excluded.introduction,"+
          "tag=excluded.tag,updated_at=datetime('now')"
        ).bind(roomId,introduction,tag).run();
        return reply({room_id:roomId,introduction,tag,
          tag_is_access_policy:false,updated:true},200,cors);
      }
      // Room-specific chat, microphone and entry policies remain independent
      // of D1 entry locks and of the public theme gallery.
      if(parts.length===5&&action==='policy'){
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_policy_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET')return reply(await coordinator.roomPolicyRead(),200,cors);
        if(request.method!=='PUT')return fail('method_not_allowed',405,cors);
        if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
        const body=await readBody(request);
        const allowed=['chat_mode','mic_mode','super_mic','password_action','password'];
        if(Object.keys(body).some(key=>!allowed.includes(key))||
           (body.chat_mode!==undefined&&!['anyone','admins','owner'].includes(body.chat_mode))||
           (body.mic_mode!==undefined&&!['anyone','admins','owner'].includes(body.mic_mode))||
           (body.super_mic!==undefined&&typeof body.super_mic!=='boolean')||
           (body.password_action!==undefined&&
            !['set','clear','keep'].includes(body.password_action))||
           (body.password!==undefined&&body.password_action!=='set')||
           (body.password_action==='set'&&
            (typeof body.password!=='string'||!/^[0-9]{4,12}$/.test(body.password))))
          return fail('invalid_room_policy',400,cors);
        if(body.super_mic===false&&member.seat_no===null){
          const active=await coordinator.publishedFor(uid);
          try{
            for(const session of active)
              await forceCloseMicrophone(env,session.sessionId);
          }catch(error){
            console.warn('room_policy_audio_revocation_pending',error?.message);
            return fail('voice_policy_change_unavailable',502,cors);
          }
          if(active.length)await coordinator.withdrawUser(uid,false);
        }
        const result=await coordinator.roomPolicyUpdate(body);
        if(result.error)return fail(result.error,400,cors);
        return reply(result,200,cors);
      }
      // Every listener reads shared music, but only a verified moderator may
      // change it. Never take permissions from browser-declared role flags.
      if(parts.length===5&&action==='music'){
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_music_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET')return reply(await coordinator.roomMusicRead(),200,cors);
        if(request.method!=='PUT')return fail('method_not_allowed',405,cors);
        if(room.owner_id!==uid&&!await isRoomAdmin(env,roomId,uid))
          return fail('room_music_moderator_only',403,cors);
        const body=await readBody(request);
        const mode=body.action;
        if(!['library','local','stop','stop_self','heartbeat'].includes(mode))
          return fail('invalid_music_action',400,cors);
        let track=null;
        if(mode==='library'){
          if(!Number.isSafeInteger(body.track_id)||body.track_id<1)
            return fail('invalid_music_track',400,cors);
          track=await env.VOICE_ROOMS.getByName(MUSIC_LIBRARY_OBJECT)
            .musicLibraryTrack(body.track_id);
          if(!track)return fail('music_track_unavailable',404,cors);
        }
        if(mode==='local'){
          const title=musicTitle(body.title);
          if(!title)return fail('invalid_music_track',400,cors);
          track={title};
        }
        const result=await coordinator.roomMusicSet(uid,mode,track);
        if(result.error)return fail(result.error,409,cors);
        return reply(result,200,cors);
      }
      // A room-entry lock is distinct from mic-seat locks. Existing members
      // stay in the room; new guests cannot enter until Owner/Admin unlocks.
      if(parts.length===5 && action==='access-lock') {
        if(!member)return fail('join_room_first',403,cors);
        if(request.method==='GET')
          return reply({room_id:roomId,...await readRoomAccessLock(env.DB,roomId)},200,cors);
        if(request.method==='PUT') {
          if(room.owner_id!==uid && !await isRoomAdmin(env,roomId,uid))
            return fail('room_moderator_only',403,cors);
          const body=await readBody(request);
          if(typeof body.locked!=='boolean')return fail('invalid_room_access_lock',400,cors);
          const state=await writeRoomAccessLock(env.DB,roomId,uid,body.locked);
          return reply({room_id:roomId,...state},200,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      // Verified owners and assigned Room Admins may invite an unseated member
      // to an unlocked mic seat. Invitation acceptance is still voluntary.
      if(parts.length===5 && action==='invitations') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_invites_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET')return reply(await coordinator.seatInvitePending(uid),200,cors);
        if(request.method==='POST') {
          if(room.owner_id!==uid && !await isRoomAdmin(env,roomId,uid))
            return fail('room_moderator_only',403,cors);
          const body=await readBody(request);
          if(!Number.isInteger(body.seat_no)||body.seat_no<1||
             body.seat_no>room.seat_count||
             typeof body.target_public_id!=='string'||!PUBLIC_ID.test(body.target_public_id))
            return fail('invalid_invitation',400,cors);
          const target=await env.DB.prepare(
            'SELECT u.auth_uid,u.status,m.seat_no FROM sharika_room_members m '+
            'JOIN sharika_users u ON u.auth_uid=m.user_id WHERE m.room_id=? AND u.public_no=?'
          ).bind(roomId,Number(body.target_public_id)).first();
          if(!target||target.status!=='active'||target.auth_uid===uid||
             target.seat_no!==null)return fail('invite_target_unavailable',409,cors);
          const result=await coordinator.seatInviteSend(roomId,uid,target.auth_uid,body.seat_no);
          if(result.error)return fail(result.error,
            result.error==='invite_rate_limited'?429:409,cors);
          return reply({invitation:result},201,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      if(parts.length===6 && action==='invitations' &&
         parts[5]==='respond' && request.method==='POST') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_invites_unavailable',503,cors);
        const body=await readBody(request);
        if(body.accept){
          const policy=await env.VOICE_ROOMS.getByName('sharika:'+roomId).roomPolicyRead();
          if(policy.mic_mode==='owner'&&room.owner_id!==uid)
            return fail('room_mic_owner_only',403,cors);
          if(policy.mic_mode==='admins'&&room.owner_id!==uid&&
             !await isRoomAdmin(env,roomId,uid))
            return fail('room_mic_admin_only',403,cors);
        }
        if(!Number.isInteger(body.seat_no)||body.seat_no<1||
           body.seat_no>room.seat_count||typeof body.accept!=='boolean')
          return fail('invalid_invitation_response',400,cors);
        const result=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .seatInviteRespond(roomId,uid,body.seat_no,body.accept);
        if(result.error)return fail(result.error,
          result.error==='invite_not_found'?404:409,cors);
        return reply(result,200,cors);
      }
      // Persistent, owner-editable room announcement. Every newly joined member
      // reads the same text from D1; it never modifies chat or wallet balances.
      if(parts.length===5 && action==='announcement'){
        if(!member)return fail('join_room_first',403,cors);
        if(request.method==='GET'){
          const row=await env.DB.prepare(
            'SELECT body,updated_at FROM sharika_room_announcements WHERE room_id=?'
          ).bind(roomId).first();
          return reply({room_id:roomId,text:row?.body||'',updated_at:row?.updated_at||null},200,cors);
        }
        if(request.method==='PUT'){
          if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
          const body=await readBody(request);
          if(typeof body.text!=='string'||body.text.length>280)
            return fail('invalid_room_announcement',400,cors);
          const value=body.text.trim();
          await env.DB.prepare(
            "INSERT INTO sharika_room_announcements(room_id,body,updated_by,updated_at) VALUES(?,?,?,datetime('now')) "+
            "ON CONFLICT(room_id) DO UPDATE SET body=excluded.body,updated_by=excluded.updated_by,updated_at=excluded.updated_at"
          ).bind(roomId,value,uid).run();
          return reply({room_id:roomId,text:value,saved:true},200,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      // Room Tools: authenticated, per-room coordination without wallet bets
      // or client-generated results. Never treat a room game as a coin payout.
      if(parts.length===6 && action==='tools' && ['GET','POST'].includes(request.method)){
        if(!member)return fail('join_room_first',403,cors);
        const kind=parts[5];
        const allowed=['counter','wheel','smash-eggs','dice','number','rps',
          'gift-count','clean-text','pk','mic-pk','jackpot','red-envelope','coin-envelope'];
        if(!allowed.includes(kind))return fail('room_tool_not_found',404,cors);
        const moderator=room.owner_id===uid||await isRoomAdmin(env,roomId,uid);
        // Virtual-coin packets use isolated D1 escrow, not room practice state.
        // Keep the production/Play economy closed until legal, migration and QA
        // gates have passed. A missing explicit virtual-only flag also fails shut.
        if(kind==='coin-envelope'){
          if(env.SHARIKA_COINS_CASH_REDEEMABLE!=='false' || playVirtualOnly(env))
            return fail('coin_packet_not_available',403,cors);
          const actor=await assertActive(env.DB,uid);
          const response=await handleCoinEnvelope({
            request,db:env.DB,uid,roomId,actor,readBody,reply,fail,cors
          });
          // Publish only *after* the D1-triggered wallet/ledger transaction
          // succeeds. Announcement delivery must never replay a payout.
          if(response.status===201 && request.method==='POST' && env.VOICE_ROOMS){
            const result=await response.clone().json();
            const packet=result.state;
            const points=result.action==='claim'?
              Number(result.self?.points):Number(packet?.amount);
            if(packet&&Number.isSafeInteger(points)&&points>0){
              const actorId=publicId(actor.public_no);
              try{
                await env.VOICE_ROOMS.getByName(
                  'sharika:room-party:global:staging').roomPartyGlobalPublish({
                    event_key:roomId+':'+packet.round_id+':'+result.action+':'+actorId,
                    kind:result.action==='send'?'coin_packet_sent':'coin_packet_claimed',
                    room_id:roomId,room_name:room.name,
                    actor_id:actorId,actor_name:txt(actor.name,80)||'Member',
                    actor_pic:actor.pic||'',owner_name:packet.owner.name,
                    packet_id:packet.round_id,points,
                    expires_at_ms:packet.expires_at_ms
                  });
              }catch(error){console.warn('coin_packet_global_notice_delayed',error?.message);}
              if(result.action==='claim'){
                try{
                  await env.VOICE_ROOMS.getByName('sharika:'+roomId)
                    .roomChatCoinPacketWinner({
                      uid,public_id:actorId,display_name:txt(actor.name,80)||'Member',
                      coins:points,round_id:packet.round_id
                    });
                }catch(error){
                  // The D1 wallet payout is complete. A chat failure must
                  // never trigger a second financial transaction.
                  console.warn('coin_packet_winner_chat_delayed',error?.message);
                }
              }
            }
          }
          return response;
        }
        // Server-owned, zero-stake party features. Signed-in members may
        // join/claim; only verified moderators can start hosted rounds.
        // These endpoints never perform virtual-coin debits or payouts.
        if(['jackpot','smash-eggs','red-envelope'].includes(kind)){
          if(!env.VOICE_ROOMS)return fail('room_tools_unavailable',503,cors);
          const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
          const actor=await assertActive(env.DB,uid);
          const actorId=publicId(actor.public_no);
          if(request.method==='GET')
            return reply(await coordinator.roomPartyRead(kind,actorId),200,cors);
          const body=await readBody(request);
          const result=await coordinator.roomPartyAct(kind,uid,actorId,
            txt(actor.name,80)||'Member',actor.pic||'',moderator,body);
          if(result.error)return fail(result.error,
            result.error==='room_moderator_only'?403:
            result.error.endsWith('_cooldown')?429:
            result.error.startsWith('invalid_')?400:409,cors);
          // Only real, successful red-envelope actions may enter the global
          // feed. The stable event key prevents retry/replay duplicates.
          if(kind==='red-envelope'&&!result.duplicate&&
             ['send','claim'].includes(body.action)&&result.state){
            const packet=result.state;
            const claimant=packet.players?.find(p=>p.id===actorId);
            const points=body.action==='send'?packet.amount:claimant?.points;
            if(Number.isSafeInteger(points)&&points>0){
              const event={
                event_key:roomId+':'+packet.round_id+':'+body.action+':'+actorId,
                kind:body.action==='send'?'packet_sent':'packet_claimed',
                room_id:roomId,room_name:room.name,
                actor_id:actorId,actor_name:txt(actor.name,80)||'Member',
                actor_pic:actor.pic||'',owner_name:packet.owner.name,
                packet_id:packet.round_id,points,
                expires_at_ms:packet.expires_at_ms
              };
              try{
                await env.VOICE_ROOMS.getByName(
                  'sharika:room-party:global:staging').roomPartyGlobalPublish(event);
              }catch(error){
                // Never turn an already committed claim into a failed retry.
                console.warn('packet_global_announcement_pending',error?.message);
              }
            }
          }
          return reply(result,result.duplicate?200:201,cors);
        }
        if(kind==='pk'||kind==='mic-pk'){
          if(!env.VOICE_ROOMS)return fail('room_tools_unavailable',503,cors);
          const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
          if(request.method==='POST'){
            if(!moderator)return fail('room_moderator_only',403,cors);
            const body=await readBody(request);
            if(body.action!=='start'||!PUBLIC_ID.test(String(body.left_id||''))||
               !PUBLIC_ID.test(String(body.right_id||''))||
               body.left_id===body.right_id)return fail('invalid_pk_participants',400,cors);
            const members=await env.DB.prepare(
              'SELECT u.public_no,u.name,m.seat_no FROM sharika_room_members m '+
              'JOIN sharika_users u ON u.auth_uid=m.user_id '+
              "WHERE m.room_id=? AND u.status='active' AND u.public_no IN (?,?)"
            ).bind(roomId,Number(body.left_id),Number(body.right_id)).all();
            const rows=members.results||[];
            if(rows.length!==2||(kind==='mic-pk'&&rows.some(row=>
              !Number.isInteger(row.seat_no)||row.seat_no<1)))
              return fail('pk_participants_not_in_room',409,cors);
            const left=rows.find(row=>publicId(row.public_no)===body.left_id);
            const right=rows.find(row=>publicId(row.public_no)===body.right_id);
            if(!left||!right)return fail('pk_participants_not_in_room',409,cors);
            await coordinator.roomToolPkStart(kind,
              {id:body.left_id,name:txt(left.name,80)||'Member'},
              {id:body.right_id,name:txt(right.name,80)||'Member'});
          }
          const snapshot=await coordinator.roomToolRead(kind);
          const state=snapshot.state;
          if(!state)return reply(snapshot,200,cors);
          const sqlTime=time=>new Date(time).toISOString().slice(0,19).replace('T',' ');
          const sums=await env.DB.prepare(
            'SELECT u.public_no AS id,COALESCE(SUM(e.price_coins*e.quantity),0) AS score '+
            'FROM sharika_gift_events e JOIN sharika_users u ON u.auth_uid=e.recipient_uid '+
            'WHERE e.room_id=? AND e.created_at>=? AND e.created_at<=? '+
            'AND u.public_no IN (?,?) GROUP BY u.public_no'
          ).bind(roomId,sqlTime(state.started_at_ms),
            sqlTime(Math.min(Date.now(),state.ends_at_ms)),
            Number(state.left.id),Number(state.right.id)).all();
          const scores=new Map((sums.results||[]).map(row=>
            [publicId(row.id),Number(row.score)||0]));
          const leftScore=scores.get(state.left.id)||0;
          const rightScore=scores.get(state.right.id)||0;
          return reply({...snapshot,state:{...state,left_score:leftScore,
            right_score:rightScore,ended:Date.now()>=state.ends_at_ms,
            winner_public_id:Date.now()<state.ends_at_ms?null:
              leftScore===rightScore?'draw':leftScore>rightScore?state.left.id:state.right.id}},
              200,cors);
        }
        if(kind==='gift-count'){
          if(request.method!=='GET')return fail('method_not_allowed',405,cors);
          const counts=await env.DB.prepare(
            'SELECT COUNT(*) AS events,COALESCE(SUM(quantity),0) AS gifts, '+
            'COALESCE(SUM(price_coins*quantity),0) AS coins, '+
            "SUM(CASE WHEN created_at>=datetime('now','-7 days') THEN quantity ELSE 0 END) AS last_seven_days "+
            'FROM sharika_gift_events WHERE room_id=?'
          ).bind(roomId).first();
          return reply({room_id:roomId,events:Number(counts?.events)||0,
            gifts:Number(counts?.gifts)||0,coins:Number(counts?.coins)||0,
            last_seven_days:Number(counts?.last_seven_days)||0,
            metric:'verified_gift_events',virtual_only:true},200,cors);
        }
        if(kind==='clean-text'){
          if(request.method!=='POST')return fail('method_not_allowed',405,cors);
          if(!moderator)return fail('room_moderator_only',403,cors);
          if(!env.VOICE_ROOMS)return fail('room_tools_unavailable',503,cors);
          const result=await env.VOICE_ROOMS.getByName('sharika:'+roomId).roomChatClear();
          return reply(result,200,cors);
        }
        if(!env.VOICE_ROOMS)return fail('room_tools_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET')return reply(await coordinator.roomToolRead(kind),200,cors);
        if(kind==='counter'&&!moderator)return fail('room_moderator_only',403,cors);
        const actor=await assertActive(env.DB,uid);
        const body=await readBody(request);
        const result=await coordinator.roomToolAct(kind,uid,publicId(actor.public_no),
          txt(actor.name,80)||'Member',body);
        if(result.error)return fail(result.error,
          result.error==='room_tool_rate_limited'?429:409,cors);
        return reply(result,200,cors);
      }
      // Text chat is real-time room data, not a browser-only fake conversation.
      // Only verified members may read or send, and the Worker supplies identity.
      if (parts.length === 5 && action === 'chat') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_chat_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET') {
          const raw=url.searchParams.get('after')||'0';
          if(!/^[0-9]{1,12}$/.test(raw) || !Number.isSafeInteger(Number(raw)))
            return fail('invalid_chat_cursor',400,cors);
          return reply(await coordinator.roomChatRead(uid,Number(raw)),200,cors);
        }
        if(request.method==='POST') {
          const payload=await readBody(request);
          const policy=await coordinator.roomPolicyRead();
          if(policy.chat_mode==='owner'&&room.owner_id!==uid)
            return fail('room_chat_owner_only',403,cors);
          if(policy.chat_mode==='admins'&&room.owner_id!==uid&&
             !await isRoomAdmin(env,roomId,uid))
            return fail('room_chat_admin_only',403,cors);
          const message=typeof payload.body==='string'?payload.body.trim():'';
          const requestId=typeof payload.request_id==='string'?payload.request_id.trim():'';
          if(!message||message.length>300||
             !/^[a-zA-Z0-9:_-]{12,80}$/.test(requestId))
            return fail('invalid_room_message',400,cors);
          const user=await assertActive(env.DB,uid);
          const result=await coordinator.roomChatSend(uid,publicId(user.public_no),
            txt(user.name,80)||'Member',message,requestId);
          if(result.error)return fail(result.error,
            result.error==='message_rate_limited'?429:409,cors);
          return reply(result,result.duplicate?200:201,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      // Ephemeral room-wide emoji reactions: authenticate both the sender and
      // their current mic seat. Clients never choose another member's ID.
      if(parts.length===5 && action==='reactions') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_reactions_unavailable',503,cors);
        const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
        if(request.method==='GET') {
          const after=url.searchParams.get('after')||'0';
          if(!/^[0-9]{1,12}$/.test(after)||!Number.isSafeInteger(Number(after)))
            return fail('invalid_reaction_cursor',400,cors);
          return reply(await coordinator.roomReactionRead(Number(after)),200,cors);
        }
        if(request.method==='POST') {
          if(room.owner_id!==uid &&
             (!Number.isInteger(member.seat_no)||member.seat_no<1))
            return fail('take_mic_seat_first',403,cors);
          const body=await readBody(request);
          const permitted=new Set(['😂','😍','😎','🔥','👏','🎉','😭','😡',
            '🥳','😘','🤩','👍','🙏','💯','😴','💖']);
          if(typeof body.emoji!=='string'||!permitted.has(body.emoji)||
             typeof body.request_id!=='string'||
             !/^[a-zA-Z0-9:_-]{12,80}$/.test(body.request_id))
            return fail('invalid_seat_reaction',400,cors);
          const sender=await assertActive(env.DB,uid);
          const result=await coordinator.roomReactionSend(uid,publicId(sender.public_no),
            body.emoji,body.request_id);
          if(result.error)return fail(result.error,
            result.error==='reaction_rate_limited'?429:409,cors);
          return reply(result,result.duplicate?200:201,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      if (parts.length === 5 && action === 'join' && request.method === 'POST') {
        if(!env.VOICE_ROOMS)return fail('room_presence_unavailable',503,cors);
        const ban=await env.DB.prepare(
          'SELECT banned_until_ms FROM sharika_room_bans WHERE room_id=? AND user_id=?'
        ).bind(roomId,uid).first();
        if(ban&&Number(ban.banned_until_ms)>Date.now())
          return fail('room_temporarily_blocked',403,cors);
        if (!member) {
          const privileged=room.owner_id===uid||await isRoomAdmin(env,roomId,uid);
          // Room passwords and the D1 entry lock are independent controls:
          // validate the guest password before the atomic membership insert.
          // The insert still rechecks the lock to prevent a join/lock race.
          if(!privileged){
            const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
            const policy=await coordinator.roomPolicyRead();
            if(policy.password_required){
              const body=await readBody(request);
              const check=await coordinator.roomPasswordCheck(uid,body.password);
              if(!check.allowed)return fail(check.error,403,cors);
            }
          }
          // Guests are admitted with one conditional D1 statement. A lock
          // racing with their join cannot slip between a read and the insert.
          const added=privileged
            ?await env.DB.prepare("INSERT OR IGNORE INTO sharika_room_members(room_id,user_id,role) VALUES(?,?,'member')")
              .bind(roomId,uid).run()
            :await env.DB.prepare(
              "INSERT OR IGNORE INTO sharika_room_members(room_id,user_id,role) "+
              "SELECT ?,?,'member' WHERE NOT EXISTS ("+
              'SELECT 1 FROM sharika_room_access_locks WHERE room_id=? AND locked=1)'
            ).bind(roomId,uid,roomId).run();
          if(!privileged && !added.meta?.changes){
            const current=await env.DB.prepare(
              'SELECT * FROM sharika_room_members WHERE room_id=? AND user_id=?'
            ).bind(roomId,uid).first();
            if(!current)return fail('room_locked',403,cors);
          }
        }
        // Joining a room never places someone on a mic. This also resets a
        // retained owner seat from an older client/session.
        await env.DB.prepare(
          'UPDATE sharika_room_members SET seat_no=NULL WHERE room_id=? AND user_id=?'
        ).bind(roomId,uid).run();
        const saved = await env.DB.prepare('SELECT * FROM sharika_room_members WHERE room_id=? AND user_id=?').bind(roomId,uid).first();
        await roomPresence(env)
          .presenceJoin(uid,roomId);
        // The session boundary is established BEFORE the public arrival
        // event. Prior chat, gift receipts and entries stay in the audit
        // store, but this visitor cannot replay them even with after=0.
        if(env.VOICE_ROOMS){
          // The gift cursor is security-sensitive: finish it and establish
          // the visitor's private message boundary BEFORE returning a join.
          // Entry cosmetics are independent and must not add three more D1
          // reads plus a second Durable Object round-trip to mobile latency.
          const latestGift=await env.DB.prepare(
            'SELECT COALESCE(MAX(id),0) AS id FROM sharika_gift_events WHERE room_id=?'
          ).bind(roomId).first();
          const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
          await coordinator.beginRoomVisit(uid,Number(latestGift?.id)||0);
          const entryDetails=Promise.all([
            assertActive(env.DB,uid),
            readEquipped(env.DB,uid),
            readSvipLevel(env.DB,uid)
          ]);
          const announceEntry=entryDetails.then(async ([entrant,equipped,svipLevel])=>{
            const entry=Object.prototype.hasOwnProperty.call(equipped,'entry_style')
              ?equipped.entry_style:svipLevel>=1&&svipLevel<=8
                ?'svip-entry-'+String(svipLevel).padStart(2,'0')
                :(entrant.entry_style||'');
            // Genuine join notices still reach every active attendee; the
            // visual effect may load after the verified room has opened.
            await coordinator.roomEntryAnnounce(
              uid,publicId(entrant.public_no),txt(entrant.name,80)||'Member',entry||'standard');
          });
          if(typeof ctx?.waitUntil==='function'){
            ctx.waitUntil(announceEntry.catch(error=>
              console.warn('sharika_room_entry_announcement_delayed',error.message)));
          }else await announceEntry;
        }
        return reply({ member: saved, owner: room.owner_id === uid }, 200, cors);
      }
      if (parts.length === 5 && action === 'leave' && request.method === 'POST') {
        // Remove the visible room ID immediately, including for the owner
        // whose D1 membership remains for permission checks. The coordinator
        // also blocks any delayed heartbeats from this departed visit.
        if(env.VOICE_ROOMS)await roomPresence(env)
          .presenceLeave(uid,roomId);
        if (room.owner_id === uid) {
          await env.DB.prepare('UPDATE sharika_room_members SET seat_no=NULL WHERE room_id=? AND user_id=?')
            .bind(roomId, uid).run();
        } else {
          await env.DB.prepare('DELETE FROM sharika_room_members WHERE room_id=? AND user_id=?').bind(roomId, uid).run();
        }
        if(env.VOICE_ROOMS){
          const coordinator=env.VOICE_ROOMS.getByName('sharika:'+roomId);
          await coordinator.roomMusicStopFor(uid);
          await coordinator.endRoomVisit(uid);
          await coordinator.seatInviteClear(uid);
        }
        return reply({ left: true, owner: room.owner_id === uid }, 200, cors);
      }
      // Day/week/month room rankings show real senders to members of this
      // room only. This read-only leaderboard never awards or moves coins.
      if (parts.length===5 && action==='contributors' && request.method==='GET') {
        if(!member)return fail('join_room_first',403,cors);
        const period=url.searchParams.get('period')||'monthly';
        if(!['daily','weekly','monthly'].includes(period))
          return fail('invalid_ranking_period',400,cors);
        const kind=url.searchParams.get('kind')||'riches';
        if(!['riches','lucky'].includes(kind))
          return fail('invalid_ranking_kind',400,cors);
        const now=new Date();
        const since=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),
          period==='monthly'?1:now.getUTCDate()));
        if(period==='weekly')
          since.setUTCDate(since.getUTCDate()-(since.getUTCDay()+6)%7);
        const after=since.toISOString().slice(0,19).replace('T',' ');
        const offset=Number(url.searchParams.get('offset')||0);
        if(!Number.isSafeInteger(offset)||offset<0)return fail('invalid_ranking_offset',400,cors);
        const fromSent=kind==='riches';
        // Special ID is an expiring alias in sharika_special_ids, not a
        // column of sharika_users. Use the shared active-only selector.
        const senderSpecialSelect=activeSpecialSelect('u');
        const rowsQuery=fromSent
          ? 'SELECT u.public_no AS sender_no,u.name AS sender_name,'+
            'u.pic AS sender_pic,'+senderSpecialSelect+','+
            'SUM(t.total_coins) AS total '+
            'FROM sharika_gift_transactions t '+
            'JOIN sharika_users u ON u.auth_uid=t.sender_uid '+
            'WHERE t.room_id=? AND t.created_at>=? '+
            'GROUP BY t.sender_uid '+
            'ORDER BY total DESC,u.public_no ASC LIMIT 31 OFFSET ?'
          : 'SELECT u.public_no AS sender_no,u.name AS sender_name,'+
            'u.pic AS sender_pic,'+senderSpecialSelect+','+
            'SUM(e.price_coins*e.quantity) AS total '+
            'FROM sharika_gift_events e '+
            'JOIN sharika_users u ON u.auth_uid=e.recipient_uid '+
            'WHERE e.room_id=? AND e.created_at>=? '+
            'GROUP BY e.recipient_uid '+
            'ORDER BY total DESC,u.public_no ASC LIMIT 31 OFFSET ?';
        const totalQuery=fromSent
          ? 'SELECT COALESCE(SUM(total_coins),0) AS total '+
            'FROM sharika_gift_transactions WHERE room_id=? AND created_at>=?'
          : 'SELECT COALESCE(SUM(price_coins*quantity),0) AS total '+
            'FROM sharika_gift_events WHERE room_id=? AND created_at>=?';
        const [group,summary]=await Promise.all([
          env.DB.prepare(rowsQuery).bind(roomId,after,offset).all(),
          env.DB.prepare(totalQuery).bind(roomId,after).first()
        ]);
        return reply({room_id:roomId,period,kind,timezone:'UTC',
          metric:fromSent?'coins_sent':'coins_received_in_room',
          since_utc:since.toISOString(),
          total_contribution_coins:Number(summary?.total)||0,
          next_offset:(group.results||[]).length>30?offset+30:null,
          leaders:(group.results||[]).slice(0,30).map((row,i)=>({
            rank:offset+i+1,name:row.sender_name||'Member',
            pic:row.sender_pic||null,
            public_id:publicId(row.sender_no),
            display_id:row.special_id||publicId(row.sender_no),
            total:Number(row.total)||0
          }))},200,cors);
      }
      // Claim against verified accruals, net of prior weekly payouts and claims.
      // A single SQL statement and its trigger serialize concurrent wallet credits.
      if(parts.length===5&&action==='rewards'&&['GET','POST'].includes(request.method)){
        if(room.owner_id!==uid)return fail('room_owner_only',403,cors);
        const balances=`
          SELECT
            (SELECT COALESCE(SUM(reward_hundredths),0) FROM sharika_room_weekly_accruals
              WHERE room_id=?1 AND owner_uid=?2) AS earned,
            (SELECT COALESCE(SUM(coins_paid),0) FROM sharika_room_weekly_payouts
              WHERE room_id=?1 AND owner_uid=?2) AS weekly,
            (SELECT COALESCE(SUM(coins),0) FROM sharika_room_reward_claims
              WHERE room_id=?1 AND owner_uid=?2) AS claimed
        `;
        if(request.method==='POST'){
          const claim=await env.DB.prepare(`
            INSERT INTO sharika_room_reward_claims(room_id,owner_uid,coins)
            SELECT ?1,?2,(earned/100)-weekly-claimed FROM (${balances})
            WHERE (earned/100)>weekly+claimed
              AND EXISTS(SELECT 1 FROM sharika_rooms WHERE id=?1 AND owner_id=?2)
            RETURNING coins
          `).bind(roomId,uid).first();
          return reply({claimed_coins:Number(claim?.coins)||0},200,cors);
        }
        const balance=await env.DB.prepare(balances).bind(roomId,uid).first();
        const paid=Number(balance.weekly)+Number(balance.claimed);
        const pending=Math.max(0,Number(balance.earned)-paid*100);
        const recorded=await env.DB.prepare(
          'SELECT COALESCE(SUM(reward_hundredths),0) AS points '+
          'FROM sharika_regular_room_rewards WHERE room_id=?'
        ).bind(roomId).first();
        return reply({room_id:roomId,regular_gift_percent:10,
          reward_hundredths:Number(recorded?.points)||0,
          regular_reward_hundredths:Number(recorded?.points)||0,
          // Regular reward rows are immutable and their trigger verifies
          // reward_hundredths = transaction.total_coins * 10.
          // This is lifetime eligible virtual-gift volume, not an amount
          // that can be reset or claimed again.
          verified_room_transaction_coins:Math.max(0,
            Math.floor((Number(recorded?.points)||0)/10)),
          owner_wallet_credited_coins:paid,
          claimable_coins:Math.floor(pending/100),
          pending_hundredths:pending,withdrawal_enabled:false},200,cors);
      }
      // Gift sending uses the real D1 catalog and an all-or-nothing ledger.
      // Lucky/random-payout items remain blocked pending cashout compliance.
      if (parts.length===5 && action==='gifts') {
        if(!member)return fail('join_room_first',403,cors);
        if(request.method==='GET') {
          if(!env.VOICE_ROOMS)return fail('room_gifts_unavailable',503,cors);
          const giftAfter=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
            .roomGiftAfter(uid);
          if(giftAfter===null)return reply({events:[]},200,cors);
          const luckyEnabled=!playVirtualOnly(env)&&env.SHARIKA_LUCKY_GIFTS_ENABLED==='true' &&
            nonRedeemableLuckyEconomy(env);
          const rows=await env.DB.prepare(
            'SELECT e.id,e.transaction_id,e.quantity,e.price_coins,e.created_at,'+
            'su.public_no AS sender_no,su.name AS sender_name,su.pic AS sender_pic,'+
            'ru.public_no AS recipient_no,ru.name AS recipient_name,ru.pic AS recipient_pic,'+
            (luckyEnabled?'g.name,g.emoji,g.tab,g.animation_url,g.audio_url,lo.payout_coins,lo.max_multiplier ':
              'g.name,g.emoji,g.tab,g.animation_url,g.audio_url,NULL AS payout_coins,NULL AS max_multiplier ')+
            'FROM sharika_gift_events e '+
            'JOIN sharika_users su ON su.auth_uid=e.sender_uid '+
            'JOIN sharika_users ru ON ru.auth_uid=e.recipient_uid '+
            'JOIN sharika_gifts g ON g.id=e.gift_id '+
            (luckyEnabled?'LEFT JOIN sharika_lucky_gift_outcomes lo ON lo.transaction_id=e.transaction_id ':'')+
            'WHERE e.room_id=? AND e.id>? ORDER BY e.id DESC LIMIT 40'
          ).bind(roomId,giftAfter).all();
          return reply({events:(rows.results||[]).reverse().map(e=>({
            id:e.id,transaction_id:e.transaction_id,
            quantity:e.quantity,price_coins:e.price_coins,
            created_at:e.created_at,sender_id:publicId(e.sender_no),
            sender_name:e.sender_name,sender_pic:e.sender_pic||null,
            recipient_id:publicId(e.recipient_no),
            recipient_name:e.recipient_name,recipient_pic:e.recipient_pic||null,
            name:e.name,emoji:e.emoji,tab:e.tab,
            animation_url:e.animation_url||'',audio_url:e.audio_url||'',
            lucky:e.tab===2&&luckyEnabled?{payout_coins:Number(e.payout_coins)||0,
              max_multiplier:Number(e.max_multiplier)||0}:null
          }))},200,cors);
        }
        if(request.method==='POST') {
          const body=await readBody(request);
          const giftId=body.gift_id,quantity=body.quantity;
          const requested=body.recipient_public_ids;
          const requestId=typeof body.request_id==='string'?body.request_id.trim():'';
          if(!Number.isSafeInteger(giftId)||giftId<1||
             !Number.isSafeInteger(quantity)||quantity<1||quantity>10||
             !Array.isArray(requested)||requested.length<1||requested.length>20||
             requested.some(x=>typeof x!=='string'||!PUBLIC_ID.test(x))||
             new Set(requested).size!==requested.length||
             !/^[a-zA-Z0-9:_-]{12,80}$/.test(requestId))
            return fail('invalid_gift_request',400,cors);
          const ids=[...requested].sort();
          const existing=await env.DB.prepare(
            'SELECT id,room_id,gift_id,quantity,recipient_ids_json,total_coins '+
            'FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?'
          ).bind(uid,requestId).first();
          if(existing){
            if(existing.room_id!==roomId||existing.gift_id!==giftId||
               existing.quantity!==quantity||
                existing.recipient_ids_json!==JSON.stringify(ids))
              return fail('idempotency_conflict',409,cors);
            const wallet=await me(env.DB,uid);
            const regularShare=await env.DB.prepare(
              'SELECT reward_hundredths FROM sharika_regular_room_rewards WHERE transaction_id=?'
            ).bind(existing.id).first();
            const ownerCredit=await env.DB.prepare(
              "SELECT delta FROM sharika_wallet_ledger WHERE auth_uid=? "+
              "AND currency='coins' AND reason='room_gift_reward' "+
              "AND request_id=('roomgift:'||?)"
            ).bind(room.owner_id,existing.id).first();
            const outcome=!playVirtualOnly(env)&&env.SHARIKA_LUCKY_GIFTS_ENABLED==='true'
              ?await env.DB.prepare(
                'SELECT payout_coins,max_multiplier FROM sharika_lucky_gift_outcomes WHERE transaction_id=?'
              ).bind(existing.id).first():null;
            return reply({duplicate:true,transaction_id:existing.id,
              coins:wallet.coins,spent_coins:existing.total_coins,
              room_reward_coins:Number(regularShare?.reward_hundredths||0)/100,
              owner_reward_coins:Number(ownerCredit?.delta)||0,
              owner_reward_pending_coins:ownerCredit?0:
                Math.floor(Number(regularShare?.reward_hundredths||0)/100),
              lucky:outcome?{payout_coins:outcome.payout_coins,
                max_multiplier:outcome.max_multiplier}:null},200,cors);
          }
          const [giftRows, recipients] = await env.DB.batch([
            env.DB.prepare(
              'SELECT id,name,emoji,tab,price_coins FROM sharika_gifts '+
              'WHERE id=? AND active=1 AND tab IN (0,1,2)'
            ).bind(giftId),
            env.DB.prepare(
              'SELECT u.auth_uid,u.public_no,u.status,u.diamonds FROM sharika_users u '+
              'JOIN sharika_room_members m ON m.user_id=u.auth_uid '+
              'WHERE m.room_id=? AND u.public_no IN ('+
              ids.map(()=>'?').join(',')+')'
            ).bind(roomId,...ids.map(Number))
          ]);
          const gift=giftRows.results[0];
          if(!gift)return fail('gift_unavailable',404,cors);
          if(playVirtualOnly(env)&&gift.tab===2)
            return fail('play_virtual_only_feature_unavailable',403,cors);
          const found=recipients.results||[];
          if(found.length!==ids.length||found.some(u=>u.status!=='active'))
            return fail('gift_recipient_unavailable',409,cors);
          // Self gifts may animate but cannot generate diamonds, XP,
          // room owner rewards, or Host/Agency/BD earnings.
          const selfGift=found.some(recipient=>recipient.auth_uid===uid);
          if(selfGift&&(found.length!==1||gift.tab===2))
            return fail('self_gift_separate_or_lucky_unavailable',400,cors);
          const diamondsPerRecipient=(gift.tab===2||selfGift)?0:
            Number(gift.price_coins)*quantity;
          if(diamondsPerRecipient>0 && found.some(recipient=>
            !Number.isSafeInteger(Number(recipient.diamonds)) ||
            Number(recipient.diamonds)>1000000000000-diamondsPerRecipient))
            return fail('diamond_balance_limit',409,cors);
          const spend=Number(gift.price_coins)*quantity*ids.length;
          if(!Number.isSafeInteger(spend)||spend<1||spend>100000000)
            return fail('gift_amount_exceeds_limit',400,cors);
          const sender=await assertActive(env.DB,uid);
          let lucky=null,benefits=null;
          if(gift.tab===2) {
            if(env.SHARIKA_LUCKY_GIFTS_ENABLED!=='true')
              return fail('lucky_gifts_disabled',503,cors);
            if(!nonRedeemableLuckyEconomy(env))
              return fail('lucky_requires_non_redeemable_coins',403,cors);
            if(sender.minor || !(ageFromDate(sender.birthdate)>=18))
              return fail('lucky_gifts_adult_only',403,cors);
            lucky=drawLuckyGift(Number(gift.price_coins),quantity*ids.length);
            benefits=luckyGiftBenefits(Number(gift.price_coins),quantity,ids.length);
            if(!Number.isSafeInteger(sender.coins-spend+lucky.payout_coins))
              return fail('lucky_wallet_limit',400,cors);
          }
          if(sender.coins<spend)return fail('insufficient_coins',409,cors);
          const recent=await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM sharika_gift_transactions WHERE sender_uid=? "+
            "AND created_at>=datetime('now','-1 minute')"
          ).bind(uid).first();
          if(Number(recent?.n||0)>=300)return fail('gift_rate_limited',429,cors);
          const txid='gift:'+requestId;
          const statements=[
            env.DB.prepare("UPDATE sharika_users SET coins=CASE WHEN status='active' "+
              "THEN coins-? ELSE -1 END,updated_at=datetime('now') WHERE auth_uid=?")
              .bind(spend,uid),
            env.DB.prepare(
              'INSERT INTO sharika_gift_transactions(sender_uid,room_id,gift_id,quantity,'+
              'recipient_ids_json,total_coins,request_id) VALUES(?,?,?,?,?,?,?)'
            ).bind(uid,roomId,giftId,quantity,JSON.stringify(ids),spend,requestId),
            env.DB.prepare(
              "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
              "VALUES(?,'coins',?,(SELECT coins FROM sharika_users WHERE auth_uid=?),'gift_sent',?)"
            ).bind(uid,-spend,uid,txid)
          ];
          if(!selfGift)statements.push(env.DB.prepare(
            'UPDATE sharika_users SET wealth_level=MAX(wealth_level,1+CAST('+
            "(SELECT COALESCE(-SUM(delta),0) FROM sharika_wallet_ledger "+
            "WHERE auth_uid=? AND currency='coins' AND reason='gift_sent')/1000 "+
            "AS INTEGER)) WHERE auth_uid=?"
          ).bind(uid,uid));
          if(lucky) {
            if(lucky.payout_coins>0) {
              statements.push(env.DB.prepare(
                "UPDATE sharika_users SET coins=coins+?,updated_at=datetime('now') "+
                "WHERE auth_uid=? AND status='active'"
              ).bind(lucky.payout_coins,uid));
              statements.push(env.DB.prepare(
                "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
                "VALUES(?,'coins',?,(SELECT coins FROM sharika_users WHERE auth_uid=?),'lucky_gift_reward',?)"
              ).bind(uid,lucky.payout_coins,uid,'lucky:'+requestId));
            }
            statements.push(env.DB.prepare(
              'INSERT INTO sharika_lucky_gift_outcomes(transaction_id,sender_uid,'+
              'payout_coins,max_multiplier,rolls_json) VALUES('+
              '(SELECT id FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?),?,?,?,?)'
            ).bind(uid,requestId,uid,lucky.payout_coins,lucky.max_multiplier,
              JSON.stringify(lucky.rolls)));
          }
          for(const recipient of found) {
            const xp=Number(gift.price_coins)*quantity;
            statements.push(env.DB.prepare(
              'INSERT INTO sharika_gift_events(transaction_id,room_id,sender_uid,'+
              'recipient_uid,gift_id,quantity,price_coins) VALUES('+
              '(SELECT id FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?),?,?,?,?,?,?)'
            ).bind(uid,requestId,roomId,uid,recipient.auth_uid,giftId,quantity,gift.price_coins));
            if(!selfGift)statements.push(env.DB.prepare(
              "UPDATE sharika_users SET xp=CASE WHEN status='active' THEN xp+? ELSE -1 END,"+
              "charm_level=MAX(charm_level,1+CAST((xp+?)/1000 AS INTEGER)),"+
              "updated_at=datetime('now') WHERE auth_uid=?"
            ).bind(xp,xp,recipient.auth_uid));
            // Ordinary gifts create diamonds for the receiver. Paid Lucky Gift
            // rewards use a separate audited trigger and must not be doubled.
            if(diamondsPerRecipient>0){
              statements.push(env.DB.prepare(
                "UPDATE sharika_users SET diamonds=CASE WHEN status='active' AND diamonds<=? "+
                "THEN diamonds+? ELSE -1 END,updated_at=datetime('now') WHERE auth_uid=?"
              ).bind(1000000000000-diamondsPerRecipient,diamondsPerRecipient,recipient.auth_uid));
              statements.push(env.DB.prepare(
                "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
                "VALUES(?,'diamonds',?,(SELECT diamonds FROM sharika_users WHERE auth_uid=?),"+
                "'gift_received','giftrecv:'||(SELECT id FROM sharika_gift_transactions "+
                "WHERE sender_uid=? AND request_id=?))"
              ).bind(recipient.auth_uid,diamondsPerRecipient,recipient.auth_uid,uid,requestId));
            }
            if(benefits)statements.push(env.DB.prepare(
              'INSERT INTO sharika_lucky_recipient_rewards(transaction_id,recipient_uid,'+
              'earned_hundredths) VALUES('+
              '(SELECT id FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?),?,?)'
            ).bind(uid,requestId,recipient.auth_uid,benefits.recipient_hundredths));
          }
          if(benefits)statements.push(env.DB.prepare(
            'INSERT INTO sharika_lucky_room_rewards(transaction_id,room_id,reward_hundredths) '+
            'VALUES((SELECT id FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?),?,?)'
          ).bind(uid,requestId,roomId,benefits.room_hundredths));
          // A verified 10% room share is recorded for every ordinary gift.
          // Its D1 trigger checks the full settled transaction amount.
          const regularRewardHundredths=(gift.tab===2||selfGift)?0:spend*10;
          if(regularRewardHundredths)statements.push(env.DB.prepare(
            'INSERT INTO sharika_regular_room_rewards(transaction_id,room_id,reward_hundredths) '+
            'VALUES((SELECT id FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?),?,?)'
          ).bind(uid,requestId,roomId,regularRewardHundredths));
          // Record owner-specific accruals alongside the settled gift.
          const ownerRewardCoins=(gift.tab===2||selfGift)?0:Math.floor(spend/10);
          if(regularRewardHundredths>0){
            statements.push(env.DB.prepare(
              'INSERT INTO sharika_room_weekly_accruals('+
              'transaction_id,room_id,owner_uid,week_start_utc,reward_hundredths) '+
              'VALUES((SELECT id FROM sharika_gift_transactions '+
              'WHERE sender_uid=? AND request_id=?),?,?,?,?)'
            ).bind(uid,requestId,roomId,room.owner_id,
              roomWeekStartUTC(Date.now()),regularRewardHundredths));
          }
          // Family was retired from the user-facing earning program. Its
          // historic Crystal records stay intact, but new gifts do not earn
          // overlapping Family commissions alongside Agency salaries.
          // Pending Host/Agency/BD earnings are recorded with the same gift
          // transaction. This never credits a spendable wallet automatically.
          if(!playVirtualOnly(env)&&!selfGift)
            statements.push(...agencyGiftEarningStatements(env.DB,uid,requestId,gift.tab));
          await env.DB.batch(statements);
          const saved=await env.DB.prepare(
            'SELECT id,total_coins FROM sharika_gift_transactions WHERE sender_uid=? AND request_id=?'
          ).bind(uid,requestId).first();
          const wallet=await me(env.DB,uid);
          // Gifts become personal notifications only after verified settlement.
          // Delivery is background work; the gift itself is already committed.
          for(const recipient of found){
            try{
              const notice=await notifyUser(env.DB,{recipientUid:recipient.auth_uid,
                kind:'gift',title:'Gift received',
                body:String(sender.name||'A member')+' sent '+quantity+' × '+gift.name,
                dedupeKey:'gift:'+saved.id+':'+recipient.auth_uid});
              if(notice.created&&notice.notification)
                ctx?.waitUntil(deliverNotification(env,notice.notification));
            }catch(error){console.error('gift_notice_failed',String(error.message||error));}
          }
          return reply({duplicate:false,transaction_id:saved.id,
            gift:{id:gift.id,name:gift.name,emoji:gift.emoji},
            coins:wallet.coins,spent_coins:spend,recipients:ids,
            quantity,recipient_diamonds_per_user:diamondsPerRecipient,
            room_reward_coins:regularRewardHundredths/100,
            owner_reward_coins:0,owner_reward_pending_coins:ownerRewardCoins,
            lucky:lucky?{payout_coins:lucky.payout_coins,
              max_multiplier:lucky.max_multiplier,
              recipient_reward_diamonds:benefits.recipient_hundredths/100,
              room_reward_coins:benefits.room_hundredths/100}:null},201,cors);
        }
        return fail('method_not_allowed',405,cors);
      }
      if (!member) return fail('join_room_first', 403, cors);
      if (parts.length === 6 && action === 'voice')
        return await handleVoiceOperation({
          request, env, room, member, uid, roomId, operation:parts[5],
          reply, fail, cors, readBody
        });
      if(parts.length===5 && action==='moderate')
        return handleRoomModeration({
          request,env,uid,room,roomId,reply,fail,cors,readBody
        });
      if(parts.length===5 && action==='bans')
        return handleRoomBanList({
          request,env,uid,room,roomId,reply,fail,cors
        });
      if(parts.length===5 && action==='kick-history')
        return handleRoomKickHistory({
          request,env,uid,room,roomId,reply,fail,cors
        });
      if(parts.length===5 && action==='admins')
        return handleRoomAdminAssignment({
          request,env,uid,room,roomId,reply,fail,cors,readBody
        });
      if(parts.length===5 && action==='kick-history')
        return handleRoomKickHistory({request,env,uid,room,roomId,reply,fail,cors});
      if(parts.length===6 && action==='locks' && parts[5]==='all' &&
         request.method==='PUT') {
        if(room.owner_id!==uid && !await isRoomAdmin(env,roomId,uid)) return fail('room_owner_only',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_seats_unavailable',503,cors);
        const body=await readBody(request);
        if(typeof body.locked!=='boolean')
          return fail('invalid_seat_lock',400,cors);
        const result=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .changeAllSeatLocks(roomId,room.seat_count,body.locked);
        if(result.error)return fail(result.error,409,cors);
        return reply(result,200,cors);
      }
      if (parts.length===5 && action==='locks' && request.method==='PUT') {
        if(room.owner_id!==uid && !await isRoomAdmin(env,roomId,uid)) return fail('room_owner_only',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_seats_unavailable',503,cors);
        const body=await readBody(request);
        if(!Number.isInteger(body.seat_no)||body.seat_no<1||
           body.seat_no>room.seat_count||typeof body.locked!=='boolean')
          return fail('invalid_seat_lock',400,cors);
        const result=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .changeSeatLock(roomId,body.seat_no,body.locked);
        if(result.error)return fail(result.error,409,cors);
        return reply(result,200,cors);
      }
      if (parts.length === 5 && action === 'seat' && request.method === 'PUT') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_seats_unavailable',503,cors);
        const body=await readBody(request);
        const seat = body.seat_no === null ? null : Number(body.seat_no);
        if(seat!==null){
          const policy=await env.VOICE_ROOMS.getByName('sharika:'+roomId).roomPolicyRead();
          if(policy.mic_mode==='owner'&&room.owner_id!==uid)
            return fail('room_mic_owner_only',403,cors);
          if(policy.mic_mode==='admins'&&room.owner_id!==uid&&
             !await isRoomAdmin(env,roomId,uid))
            return fail('room_mic_admin_only',403,cors);
        }
        if (seat !== null && (!Number.isInteger(seat) || seat < 1 ||
          seat > room.seat_count)) return fail('invalid_seat', 400, cors);
        const result=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .changeMemberSeat(roomId,uid,seat);
        if(result.error)return fail(result.error,
          result.error==='seat_locked'?409:403,cors);
        return reply(result,200,cors);
      }
      if(parts.length===5 && action==='entries' && request.method==='GET'){
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_entries_unavailable',503,cors);
        const after=url.searchParams.get('after')||'0';
        if(!/^[0-9]{1,12}$/.test(after)||!Number.isSafeInteger(Number(after)))
          return fail('invalid_entry_cursor',400,cors);
        return reply(await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .roomEntryRead(uid,Number(after)),200,cors);
      }
      if (parts.length === 5 && action === 'members' && request.method === 'GET') {
        if(!member)return fail('join_room_first',403,cors);
        if(!env.VOICE_ROOMS)return fail('room_seats_unavailable',503,cors);
        const result = await env.DB.prepare(`SELECT m.room_id,m.user_id,
          CASE WHEN m.user_id=? THEN 'owner' WHEN ra.user_id IS NOT NULL THEN 'admin' ELSE 'member' END AS role,
          m.seat_no,m.muted,m.joined_at,
          u.public_no,u.name,u.pic,u.wealth_level,u.frame_style,u.entry_style,u.medal_style,u.name_tag_style,
          ${activeSpecialSelect('u')},${publicSvipSelect('u')} FROM sharika_room_members m
          JOIN sharika_users u ON u.auth_uid=m.user_id
          LEFT JOIN sharika_room_admins ra ON ra.room_id=m.room_id AND ra.user_id=m.user_id
          WHERE m.room_id=? ORDER BY m.joined_at LIMIT 100`).bind(room.owner_id,roomId).all();
        // A member's own verified role and microphone permission must not
        // disappear just because the separately maintained presence roster
        // temporarily omits their row. Never trust a browser-supplied role.
        const ownMemberRole=(result.results||[]).find(row=>row.user_id===uid)?.role||
          (room.owner_id===uid?'owner':
            await isRoomAdmin(env,roomId,uid)?'admin':'member');
        // Show only actively joined users. A persistent owner permission row
        // is never proof that the owner is still physically in the room.
        // /join registers presence before returning, so no grace is needed.
        let live;
        try {
          const presence=roomPresence(env);
          live=new Set(await presence.presenceRoomMembers(roomId));
        } catch(error) {
          console.warn('presence_room_members_unavailable',error?.message);
          // A failed presence lookup is not an empty room.
          return fail('room_presence_unavailable',503,cors);
        }
        const visibleMembers=(result.results||[]).filter(member=>live.has(member.user_id));
        const lockedSeats=await env.VOICE_ROOMS.getByName('sharika:'+roomId)
          .lockedSeats();
        const policy=await env.VOICE_ROOMS.getByName('sharika:'+roomId).roomPolicyRead();
        const equipped=await readRoomEquipped(env.DB,roomId);
        // Room color and owner-selected photo are shared room state. Return
        // them with every member poll, so guests already inside and late
        // joiners see the same background without trusting localStorage.
        const wallpaper=room.theme==='photo' ? await env.DB.prepare(
          'SELECT version FROM sharika_room_theme_images WHERE room_id=?'
        ).bind(roomId).first() : null;
        const cover=await env.DB.prepare(
          'SELECT version FROM sharika_room_covers WHERE room_id=?'
        ).bind(roomId).first();
        const selectedCatalogId=roomThemeId(room.theme);
        const catalogBackground=selectedCatalogId!==null
          ?await catalogThemeImage(env.DB,selectedCatalogId,url.origin):null;
        const ownerPublicNo=(result.results||[]).find(row=>row.user_id===room.owner_id)?.public_no??
          (await env.DB.prepare('SELECT public_no FROM sharika_users WHERE auth_uid=?')
            .bind(room.owner_id).first())?.public_no;
        return reply({ room: roomId,room_name:room.name,room_display_id:ownerPublicNo?publicId(ownerPublicNo):null,
          // Canonical owner UID is independent of the public room number.
          // Clients must not infer ownership from room ID or cached roles.
          owner_user_id:room.owner_id,
          self_state:{role:ownMemberRole,seat_no:member.seat_no,muted:!!member.muted},
          access_locked:(await readRoomAccessLock(env.DB,roomId)).locked,
          theme:ROOM_THEMES.has(room.theme)||catalogBackground?room.theme:'mid',
          // Cover photos are independent of wallpapers. Return the latest
          // version on every authenticated room poll, even on a color theme.
          cover_url:cover?.version
            ?url.origin+'/api/v1/rooms/'+roomId+'/cover?v='+cover.version:null,
          theme_background_url:catalogBackground || (wallpaper?.version
            ? url.origin+'/api/v1/rooms/'+roomId+'/theme-image?v='+wallpaper.version
            :room.theme==='photo'&&cover?.version
              ? url.origin+'/api/v1/rooms/'+roomId+'/cover?v='+cover.version:null),
          // Room capacity is authoritative in D1; all joined devices must
          // receive current capacity even when their room card is cached.
          seat_count:room.seat_count,
          seat_frame_style:room.seat_frame_style||'grad',
          locked_seats:lockedSeats.filter(seat=>seat>=1&&seat<=room.seat_count),
          bond_pairs:await roomBondPairs(env.DB,roomId),
          members: visibleMembers.map(x => ({
          room_id: x.room_id, user_id: x.user_id, role: x.role, seat_no: x.seat_no, muted: !!x.muted,
          sharika_users: { public_id: publicId(x.public_no), name: x.name, pic: x.pic, wealth_level: x.wealth_level,
            special_id:x.special_id||null,display_id:x.special_id||publicId(x.public_no),
            ...svipAppearance(x,equipped.get(x.user_id)||{}) }
        })) }, 200, cors);
      }
      if (parts.length === 5 && action === 'voice-token' && request.method === 'POST') {
        if (!env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET || !/^wss:\/\//.test(env.LIVEKIT_URL || '')) {
          return fail('voice_not_configured', 503, cors);
        }
        // Match the SFU seat permission: the owner is a listener until they
        // deliberately choose an unlocked microphone seat, just like guests.
        const publish = Number.isInteger(member.seat_no) && member.seat_no > 0 &&
          !member.muted;
        const token = await createVoiceToken(env, uid, roomId, publish, room.owner_id === uid);
        return reply({ token, url: env.LIVEKIT_URL, room: 'sharika:' + roomId, publish }, 200, cors);
      }
    }
    // All financial, gift, game and admin mutations remain locked until ledger and role
    // migration is fully tested. Never pretend that a debit or payout succeeded.
    if (path.startsWith('/api/v1/')) return fail('migration_pending', 501, cors);
    return fail('not_found', 404, cors);
  } catch (error) {
    if(String(error?.message).includes('theme_insufficient_coins'))return fail('insufficient_coins',409,cors);
    if (error instanceof SyntaxError) return fail('invalid_json', 400, cors);
    if (error.message === 'body_too_large' || error.message === 'invalid_body') return fail(error.message, 400, cors);
    if (error.message === 'profile_not_found' || error.message === 'room_not_found') return fail(error.message, 404, cors);
    if (error.message === 'profile_unavailable') return fail(error.message, 403, cors);
    if (error.message === 'sfu_upstream_unavailable' || error.message === 'sfu_track_unavailable')
      return fail(error.message, 502, cors);
    if (/SQLITE_CONSTRAINT|UNIQUE constraint|constraint failed/i.test(error.message || '')) return fail('conflict', 409, cors);
    console.error('sharika_stage_error', error.message);
    return fail('internal_error', 500, cors);
  }
}

export default {
  fetch:handleRequest,
  scheduled(_event,env,context){
    if(env.DB){
      if(!playVirtualOnly(env)||playVirtualConfigured(env))
        context.waitUntil(settleClubWeeks(env.DB).catch(e=>console.error('club_settlement_error',e.message)));
      if(!playVirtualOnly(env)||playVirtualConfigured(env))
        context.waitUntil(settleClubMonthlyRewards(env.DB)
          .catch(e=>console.error('club_monthly_cosmetics_error',e.message)));
      context.waitUntil(syncSvipVoidedPurchases(env)
        .catch(error=>console.error('svip_refund_sync_error',error.message)));
      if(!playVirtualOnly(env)&&env.SHARIKA_COINS_CASH_REDEEMABLE==='false')
        context.waitUntil(settleExpiredCoinPackets(env.DB,Date.now(),60)
          .catch(error=>console.error('coin_packet_expiry_cron_error',error.message)));
      if(!playVirtualOnly(env))context.waitUntil(settleFruitDueBets(env.DB)
        .catch(error=>console.error('fruit_royale_settlement_cron_error',error.message)));
      context.waitUntil(expireBondInvites(env.DB,Date.now(),100,env,context)
        .catch(error=>console.error('bond_expiry_cron_error',error.message)));
      if(!playVirtualOnly(env))context.waitUntil(syncFamilyGoogleSheetIfDue(env)
        .catch(error=>console.error('family_sheets_cron_error',error.message)));
      context.waitUntil(settleLastCpWeek(env.DB,Date.now(),'system',true,env,context)
        .catch(error=>console.error('cp_weekly_reward_cron_error',error.message)));

    }
  }
};
export { publicId, ageFromDate };
