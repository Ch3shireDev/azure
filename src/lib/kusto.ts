import type { LanguageFn } from 'highlight.js'

/** Minimal KQL grammar for highlight.js, which does not ship one. */
export const kusto: LanguageFn = (hljs) => ({
  name: 'Kusto',
  aliases: ['kql'],
  case_insensitive: false,
  keywords: {
    keyword:
      'where summarize project extend join on by take top order sort asc desc let union render mv-expand parse count distinct limit kind inner leftouter rightouter fullouter innerunique and or not in has contains startswith endswith between',
    built_in:
      'ago now bin count dcount sum avg min max percentile percentiles make_series tostring toint todatetime iff isnotempty isempty strcat datetime timespan arg_max arg_min countif',
    literal: 'true false null',
  },
  contains: [
    hljs.QUOTE_STRING_MODE,
    hljs.APOS_STRING_MODE,
    hljs.C_LINE_COMMENT_MODE,
    hljs.C_NUMBER_MODE,
    { className: 'operator', begin: /\|/ },
    { className: 'number', begin: /\b\d+(ms|s|m|h|d)\b/ },
  ],
})
