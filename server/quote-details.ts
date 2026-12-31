/* What a quote can say besides the price. Everything is optional. */
export interface QuoteDetails {
  advancePaise?: number;
  sittings?: number;
  validUntil?: string; // A day, such as 2027-01-31
  terms?: string; // What happens when somebody cancels
}
