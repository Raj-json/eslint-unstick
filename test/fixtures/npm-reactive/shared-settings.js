// Settings kept in a separate module: the doctor can't see the "detect" here,
// so the crash is only discovered by actually running ESLint 10.
export const settings = { react: { version: "detect" } };
