// Called only after authentication and room membership checks.
export async function roomEffects(db,uid,input){
  if(input!==undefined){
    const {kind,enabled}=input||{};
    if(!['gift','entry'].includes(kind)||typeof enabled!=='boolean')
      return {error:'invalid_room_effect'};
    await db.prepare('INSERT INTO sharika_room_effect_preferences(auth_uid,'+kind+
      ') VALUES(?,?) ON CONFLICT(auth_uid) DO UPDATE SET '+kind+'=excluded.'+kind)
      .bind(uid,Number(enabled)).run();
  }
  const row=await db.prepare('SELECT gift,entry FROM sharika_room_effect_preferences WHERE auth_uid=?').bind(uid).first();
  return {gift:row?.gift!==0,entry:row?.entry!==0};
}
