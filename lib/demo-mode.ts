// DEMO_MODE=1 (Vercel > tprm-demo > Environment Variables, Production only)
// turns off everything that sends e-mail or writes on a schedule. The public
// demo keeps only the keepalive cron, so its data and history stay as seeded.
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "1";
}
