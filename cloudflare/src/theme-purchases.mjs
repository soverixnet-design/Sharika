export function vipThemePrice(id){return id%2===1?15000:20000;}

export function buyTheme(db,uid,key,price){
  return db.prepare('INSERT INTO sharika_theme_purchases(auth_uid,theme_key,price) VALUES(?,?,?) ON CONFLICT(auth_uid,theme_key) DO NOTHING')
    .bind(uid,key,price);
}

export async function galleryPhotoKey(bytes){
  const hash=await crypto.subtle.digest('SHA-256',Uint8Array.from(bytes,c=>c.charCodeAt(0)));
  return 'photo:'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
