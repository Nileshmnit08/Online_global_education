# EDU-WEB-033 — Video Provider Comparison

Date: 2026-12-15. Prices in US dollars, from provider pages read on this date. No account was created and nothing was purchased. Recheck prices before activating.

## 1. Recommendation

**LiveKit Cloud, starting on the free plan**, for a one-to-one classroom.

- Server-signed token per person, server-side mute and removal, signed webhooks.
- Cheapest of the three priced options once past the free allowance, in the estimates below.
- Can be self-hosted later, so the classroom is not tied to one company.

Choose **Daily** if a ready-made call screen and twice the free minutes matter more. Your mock-up is a custom screen, which favours LiveKit.

## 2. Comparison

| | LiveKit | Daily | Agora | 8x8 Jitsi (JaaS) |
|---|---|---|---|---|
| Free each month | 5,000 participant-minutes, 50 GB | 10,000 participant-minutes | 10,000 "standard minutes" (about 2,500 at HD) | 25 monthly users |
| Paid | $50: 150,000 minutes, 250 GB; then $0.0005/min, $0.12/GB | $0.004/min | HD list $3.99 per 1,000 | $99 for 300 users, then $0.99/user |
| Access control | Signed token; server can mute, remove, block rejoin | Signed token; webhooks need a card on file | Signed token, up to 24 h. Mute/remove and webhooks: not confirmed | JWT per person; webhooks |
| Interface | SDK and React components; we build the screen | Ready-made or custom | SDK; we build the screen | Embedded meeting |
| Self-hosting | Yes | No | No | Self-hosted Jitsi is separate |

Notes:

- **Video and audio quality: not measured.** I make no ranking. It needs trial calls from your users' networks.
- **Browsers (LiveKit):** Chrome, Firefox, Safari and Edge on the common desktop and mobile systems; older Safari and Firefox need a polyfill. Other providers' support lists were not checked today.
- **Agora:** its marketing page quotes $0.59 per 1,000 minutes while its documentation lists $0.99 (audio) and $3.99 (HD). The estimates use the documentation, and my reading of its minute multipliers.
- **Scale:** all are hosted services. LiveKit's free plan has a limit of 100 people connected at once.
- **Data location:** LiveKit region pinning is listed only from the $500/month plan. India is not named on the pages read.

## 3. Estimated monthly cost

Assumes 60-minute classes and, for LiveKit, about 450 MB received per person per hour. Real use depends on resolution. Recording and tax are excluded.

**One tutor, one student** (120 participant-minutes a class)

| Classes a month | LiveKit | Daily | Agora HD |
|---|---|---|---|
| 40 | Free | Free | About $9 |
| 200 | $50 | About $56 | About $85 |
| 1,000 | About $130 | About $440 | About $465 |

**Group of 12, as in the mock-up** (720 participant-minutes; needs group classes first)

| Classes a month | LiveKit | Daily | Agora HD |
|---|---|---|---|
| 40 | $50 | About $75 | About $105 |
| 200 | About $150 | About $535 | About $560 |

Agora counts the combined resolution each person receives, so a screen with many tiles can fall in the Full HD band and cost more than shown.

## 4. LiveKit behaviour that shapes the design

- Token expiry limits new connections; it does not remove someone already connected.
- After removal on LiveKit Cloud, rejoining is blocked for 10 minutes. Tokens valid for 10 minutes or less, with an explicit revocation time, close that gap.
- A server can mute a microphone. Remote unmute is off by default and should stay off.
- Webhook delivery is not guaranteed, so attendance must be able to say "unavailable".
- Its pricing page does not say what happens when free minutes run out.

## 5. Sources

- https://livekit.com/pricing
- https://docs.livekit.io/frontends/authentication/tokens/
- https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/
- https://docs.livekit.io/home/server/webhooks/
- https://livekit.com/legal/privacy-policy
- https://livekit.com/legal/terms-of-service
- https://github.com/livekit/client-sdk-js
- https://www.daily.co/pricing/video-sdk/
- https://docs.daily.co/reference/rest-api/webhooks
- https://www.agora.io/en/pricing/
- https://docs.agora.io/en/video-calling/overview/pricing
- https://docs.agora.io/en/video-calling/token-authentication/deploy-token-server
- https://cpaas.8x8.com/en/pricing/jitsi-as-a-service-pricing/
