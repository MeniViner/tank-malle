/** Changes whenever a rule or a constant of the engine changes; samples and tuning carry it. */
export const ENGINE_VERSION = 11;

/** Only legacy versions with the same acceptance scale can supply stricter limits. */
export function hasCompatibleScale(engine:unknown):engine is number{
  return typeof engine==='number' && Number.isInteger(engine) && engine>=5 && engine<=ENGINE_VERSION;
}
