import config from './playwright.config';

// Include the camera journeys normally isolated in the maintenance suite.
const journey=process.env.SCAN_JOURNEY==='1';
export default {
  ...config,
  projects:[{...config.projects![0],testIgnore:[],testMatch:journey?'**/scan-journey.bench.ts':/\/(scan-(recovery|conditions|maintenance|samples)|camera-zoom|auth-isolation|unified-vehicle)\.spec\.ts$/}],
  grep:journey?undefined:/live recovery|scan conditions|camera zoom|manual entry opens|scan attempts|one fill-up is one|one automatic fallback|two-photo flow|synthetic pixel|manual odometer|camera denial|live scanning|pending camera|A → B → A|active-vehicle switching/,
  use:{...config.use,trace:'off',video:'off'},
};
