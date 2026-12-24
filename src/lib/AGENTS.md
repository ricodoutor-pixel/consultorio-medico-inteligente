- Doctor cards and consultation payment headers show "Áreas de atuação" via src/lib/practice-areas.ts, which hides cannabinoid-medicine labels lacking an RQE, since it is not a registered specialty.
- Payment links store sanitized origin data in the attribution column of orders and appointments; mp-checkout and ot-edilson-web reuse an Orientation Pix only via _shared/pix-reuse.ts (MP status pending, under 30 min old, 10+ min before expiry) so patients never see a dead QR.

- Patient financial summary reads confirmed Orientation ledger and appointment payments separately from limited history; unreadable sources display unknown totals, not zero.
- GA4 initializes once in index.html; cookie acceptance never reloads it. GA4 enhanced history measurement owns route page views (confirmed enabled by the owner); GoogleAnalyticsProvider must not emit manual page_view events, to avoid double counting. Conversion events remain independent.
- Open Graph replacement removes the previous description before inserting its new set; DynamicSEOHead then applies route copy to one description, preventing contradictory search snippets.
