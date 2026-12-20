import { describe, expect, it } from "vitest";
import { validateLauncherConnection } from "./supabaseClient";

const userId="11111111-1111-4111-8111-111111111111";
const good=()=>({userId,accessToken:"header.payload.signature",expiresAt:Math.floor(Date.now()/1000)+3600,
  url:"https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud",publishableKey:"sb_publishable_test"});
describe("TatNet launcher credential",()=>{
  it("strips fields not needed by the game",()=>{
    const credential=good();
    expect(validateLauncherConnection({...credential,refreshToken:"must-not-cross"})).toEqual(credential);
  });
  it("rejects expired, malformed and wrong-project credentials",()=>{
    expect(()=>validateLauncherConnection({...good(),expiresAt:0})).toThrow();
    expect(()=>validateLauncherConnection({...good(),accessToken:"bad"})).toThrow();
    expect(()=>validateLauncherConnection({...good(),url:"https://another-project.supabase.co"})).toThrow();
    expect(()=>validateLauncherConnection({...good(),publishableKey:"sb_secret_test"})).toThrow();
  });
  it("rejects account or project configuration changes in the running game",()=>{
    expect(()=>validateLauncherConnection({...good(),userId:"22222222-2222-4222-8222-222222222222"},good())).toThrow();
    expect(()=>validateLauncherConnection({...good(),publishableKey:"sb_publishable_other"},good())).toThrow();
  });
});
