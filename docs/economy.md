# PoE2 Currency Exchange and farm accounting

## Source and limits

[GGG’s API reference](https://www.pathofexile.com/developer/docs/reference#currencyexchange) documents an unauthenticated CDN digest for the Currency Exchange. Regexile always requests `https://web.poecdn.com/api/currency-exchange/poe2/<hour>`. The suffix is the UTC start of a completed hour in Unix seconds. Omit it from the tool input to select the previous UTC hour. If the stream has not advanced, wait until the next UTC boundary or enter a manual observation. An absent pair, zero volume or unavailable league yields no rate. A historical result never changes to another league, realm or hour automatically.

The only aliases map to PoE2 base item IDs for [Divine Orb](https://poe2db.tw/us/Divine_Orb), [Exalted Orb](https://poe2db.tw/us/Exalted_Orb) and [Chaos Orb](https://poe2db.tw/us/Chaos_Orb). For other currencies supply exact `Metadata/Items/...` identifiers. The source and unit labels are preserved in the result. The ratio is destination volume divided by source volume. It describes trades across the whole hour and gives no guarantee of execution, stock or a price for gear.

The [12 December 2026, 04:00 UTC digest](https://web.poecdn.com/api/currency-exchange/poe2/1797048000) returned 991 markets in the initial review. A second live read of the same historical hour confirmed the recorded 1,095 Divine Orbs and 43,140 Exalted Orbs for Conquerors of Wraeclast. This implies 39.39726 Exalted Orbs per Divine Orb. The second read flagged the hour as stale. The test fixture keeps only the fields needed from two markets to exercise direction and league selection. GGG may remove historical data. The timestamp refers to the trading interval.

To reproduce with a network connection, run this in the checkout after installing dependencies.

```sh
node --import tsx -e "const {getQuote}=require('./src/domain/economy');getQuote({league:'Conquerors of Wraeclast',from:'Divine Orb',to:'Exalted Orb',hour:1797048000}).then(console.log)"
```

The server sends only the public hour, Accept and an identifying User-Agent. The default identifies the unregistered Regexile tool with a public project contact. For a deployment, set `REGEXILE_GGG_USER_AGENT` to your actual client identifier, release and contact following [GGG’s guidelines](https://www.pathofexile.com/developer/docs/index). No account token is sent. The requester rejects redirects, stops after eight seconds and limits decoded data to 8 MiB and 12,000 markets. Each process shares simultaneous reads and caches three public digests. The client waits at least two seconds between different uncached hours and respects Retry-After and reported exhausted rate windows. Multiple hosted workers have separate caches and need shared throttling if they use a common egress at scale.

## Reading a session

Set the league and accounting unit before adding costs, loot or rates. These fields lock while the log contains entries. Comparison includes other sessions with the same recipe snapshot, optional requirements, league and accounting unit. Atlas choices and actual items may differ.

Optional line currencies require a direct conversion into the session unit. Use the exact currency label saved with the rate. **Replace rate and recalculate** updates every matching entry. Known aliases identify the same underlying currency when replacing a rate. Missing pairs stay unavailable. Duplicate market pairs, malformed response types and rates above one trillion also yield no quote.

Every saved rate retains direction, observation time and source. New records also keep league, method, known item IDs and both traded volumes when available. Manual entries keep volumes unknown. Earlier logs remain readable without inventing missing details. A manual rate older than one hour or a historical observation before the most recently completed hour is marked stale. Reopening a session keeps its recorded rate.

| Field | Meaning |
| --- | --- |
| Costs | Actual amounts paid for consumed inputs. Owned supplies can cost zero cash. |
| Opportunity | Sum of explicitly declared alternative values, shown separately. A dash means none were reported. An explicit zero stays zero. |
| Realized | Total revenue received for sold units, including jackpots. |
| Stock | Unsold quantity multiplied by its recorded unit estimate. Unpriced units are counted separately. |
| Gross | Realized revenue plus priced stock. The unknown portion remains unvalued. |
| Net | Realized revenue less cash costs. Stock and opportunity values remain separate. |
| Recurring net | Sum of non-jackpot sales less paid costs. Summing these sales separately preserves small returns alongside large jackpots. The full drop remains in history. |
| Per hour | Net or recurring net multiplied by 60 and divided by total active minutes. Missing or zero duration in any selected session and arithmetic overflow leave the result unknown. |
| Mean and variance | Each session contributes one observation of recurring net divided by maps. The mean weights sessions equally. Sample variance uses n−1 and requires two sessions. Neither metric is available when a selected session has zero maps. |

These summaries describe saved sessions. They cannot estimate variance within a grouped session or guarantee future returns.

## Reproduction

`node --import tsx --test tests/economy/economy.test.ts` runs offline. It covers the recorded market pair, reciprocal direction, league and hour errors, stream end, failure and retry limits, unpriced inventory, conversion and session aggregation. Test session values are synthetic.

The account API is separate. On 12 December 2026 [registration was closed](https://www.pathofexile.com/developer/docs/index). [GGG’s character schema](https://www.pathofexile.com/developer/docs/reference) supports the PoE2 realm, including equipment, skills and three passive specialisations. Its inventory field and account, guild and public stash endpoints are marked PoE1 only. The Atlas tree reference is also specific to PoE1. No automatic Atlas, stash or inventory synchronization is inferred from the Currency Exchange.
