import { defineConfig, devices } from "@playwright/test";
process.env.TZ="Asia/Jerusalem";
process.env.CARE_AUTH_PORT="9186";
process.env.CARE_FIRESTORE_PORT="8186";
process.env.VITE_AUTH_EMULATOR_PORT="9186";
process.env.VITE_FIRESTORE_EMULATOR_PORT="8186";
export default defineConfig({
  testDir:"./e2e",testMatch:"**/vehicle-sharing.spec.ts",outputDir:"test-results/sharing",
  globalSetup:"./e2e/global-setup.ts",workers:1,timeout:120000,expect:{timeout:20000},
  use:{...devices["Desktop Chrome"],viewport:{width:430,height:900},locale:"he-IL",timezoneId:"Asia/Jerusalem",baseURL:"http://127.0.0.1:5286",trace:"retain-on-failure"},
  webServer:[
    {command:"firebase emulators:start --only auth,firestore --project demo-tankmaleh --config firebase.sharing-test.json",url:"http://127.0.0.1:8186/",timeout:120000,reuseExistingServer:false},
    {command:"vite --mode e2e --host 127.0.0.1 --port 5286 --strictPort",url:"http://127.0.0.1:5286/",timeout:120000,reuseExistingServer:false},
  ],
});
