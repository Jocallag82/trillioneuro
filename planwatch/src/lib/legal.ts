// Operator details shown in the legal pages. Set these before launch (see docs/LAUNCH.md).
export const OPERATOR = {
  name: process.env.OPERATOR_NAME || 'Planwatch.ie (operator details to be completed before launch)',
  address: process.env.OPERATOR_ADDRESS || 'Ireland',
  email: process.env.SUPPORT_EMAIL || 'hello@planwatch.ie',
  privacyEmail: process.env.PRIVACY_EMAIL || process.env.SUPPORT_EMAIL || 'privacy@planwatch.ie',
};
