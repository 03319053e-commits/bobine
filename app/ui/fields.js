// The twenty-four fields the entries come from, in the eight groups of the index.
export const GROUPS = { reason: ['num', 'comp'], matter: ['phys', 'chem', 'eng'], world: ['astro', 'earth'], life: ['life', 'med', 'food'], mind: ['mind', 'idea', 'play'], order: ['money', 'law', 'war'], voice: ['word', 'sound', 'stage'], made: ['art', 'city', 'rite', 'time', 'past'] };
export const FIELDS = Object.values(GROUPS).flat();
export const groupOf = (f) => Object.keys(GROUPS).find((k) => GROUPS[k].includes(f));
