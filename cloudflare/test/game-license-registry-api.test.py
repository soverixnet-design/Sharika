"""Fail-closed source checks for the Game License Registry admin API."""
from pathlib import Path

source = (Path(__file__).resolve().parents[1] / "src" / "private-center.mjs").read_text()
required = [
    "/api/v1/center/admin/game-licenses",
    "/api/v1/center/admin/game-license-tenants",
    "/api/v1/center/admin/game-license-issue",
    "/api/v1/center/admin/game-license-rotate",
    "/api/v1/center/admin/game-license-status",
    "if(!await superAdmin(db,uid))return deny('admin_forbidden')",
    "crypto.subtle.digest('SHA-256'",
    "secret_displayed_once:true",
    "old_secret_invalidated:true",
    "game_adapter_or_launch_qa_not_ready",
    "gate.adapter_state!=='active'",
    "gate.published!==1",
    "secrets_returned:false",
    "'secret_issued'",
    "'rotated'",
    "'suspended'",
    "'revoked'",
    "/api/v1/center/admin/game-license-product",
    "'adapter_updated'",
    "game_adapter_or_launch_qa_not_ready",
    "export async function gameLicenseAllowsLaunch",
    "SELECT p.license_enforced,p.adapter_state",
    "license_enforced=1",
    "licenseGate=await gameLicenseAllowsLaunch(db,'sharika-primary',slug)",
]
for token in required:
    assert token in source, f"missing license API guard/route: {token}"

# Never return persisted hash material or return raw secret from list/read endpoints.
list_route = source.split("if(path==='/api/v1/center/admin/game-licenses'&&request.method==='GET'){", 1)[1].split("\n }", 1)[0]
assert "secret_sha256" not in list_route
assert "license_secret" not in list_route
assert "license_secret:issued.secret" in source
assert "if(!uid)return deny('not_authenticated',401)" in source
print("Game license admin API source checks: auth, hash-only storage, one-time secret display, rotation, audit and fail-closed activation verified")

# The hosted browser redemption is a second server-side enforcement boundary.
hosted = (Path(__file__).resolve().parents[2] / "hosted-game-center" / "src" / "private-index.mjs").read_text()
assert "gameLicenseAllowsLaunch" in hosted
assert "if(!licenseGate.allowed)return json({error:'game_license_required'},403)" in hosted
assert hosted.index("gameLicenseAllowsLaunch(env.DB,'sharika-primary',slug)") < hosted.index("UPDATE sharika_game_launch_sessions SET expires_at=?")
print("Hosted game redemption license gate: checked before one-time ticket consumption")

# Mr Mar is explicitly blocked until its server wallet adapter is complete.
hosted_ids = source.split("const HOSTED_GAME_IDS=new Set([", 1)[1].split("]);", 1)[0]
wallet_ids = source.split("export const HOSTED_WALLET_GAME_IDS=new Set([", 1)[1].split("]);", 1)[0]
assert "'mrmar'" in hosted_ids
assert "'mrmar'" in wallet_ids
private_index = (Path(__file__).resolve().parents[2] / "hosted-game-center" / "src" / "private-index.mjs").read_text()
locked = private_index.split("export const LOCKED_GAME_IDS=new Set([", 1)[1].split("]);", 1)[0]
assert "'mrmar'" in locked
print("Mr Mar retains wallet adapter routing but remains locked until its complete hosted integration is approved")
