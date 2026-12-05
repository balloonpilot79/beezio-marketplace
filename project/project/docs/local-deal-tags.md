# Local deal tags

The directory's deal categories are computed when the current public feeds load.
A newly published or edited deal is classified the next time a shopper opens the
relevant tab, without approving an extra queue, running a separate cron job, or
writing tags back to business records.

- Existing eligibility, publication, checkout, and moderation are unchanged.
- A structured restaurant or service fulfillment type is preferred, followed by
  the product category, specific title terms, the public business category, and a
  clear description match. Ambiguous or unknown offers remain under All deals.
- The feed's recorded city and state (or matching ZIP where the city is absent)
  determine town eligibility. Text cannot assign or change a town. Pickup and
  service availability still follow the site's existing fulfillment rules.
- Category pages show up to three offers separately from normal business
  listings, classifieds inventory, and bookable services. The full results are
  under Direct Deals. Product-linked deal posts and catalog offers are
  deduplicated in the category views.
- The static town directory provides links to filtered deal pages. Its data
  still comes from storage snapshots; it does not query live deals on the
  directory page. Events remain a separate publishing flow.

Rules and town matching: `shared/localDealTags.ts`. Existing feed projection:
`src/utils/taggedLocalDeals.ts`. Regression tests:
`src/utils/taggedLocalDeals.test.ts`.
