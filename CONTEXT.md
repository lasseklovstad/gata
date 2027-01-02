# Gata

Members' site for "gata" — a community of people. Members log in with an email and either a one-time code or a password. A domain **User** can be linked to one or more **External Users** (login identities).

## Language

**User**:
The domain-level person in gata (table `gata_user`). Carries roles, contingents, responsibilities. May link one or more **External Users**.
_Avoid_: Account, member (member is a role a User can have).

**External User**:
A login identity (table `external_user`). The id prefix says where it came from: `email|`, or `google-oauth2|`, `facebook|` and `auth0|` from when Auth0 handled all logins. One **User** can have several. The one stored in the session is the identity the person authenticated with.
_Avoid_: Auth0 user (only in code comments referencing the provider).

**Last active** (`lastSeen` in code):
The last time we observed an **External User** being active on the site (any page load), not the last time they authenticated. Stored on the External User, written by the root loader on every page load. Shown as "Sist aktiv".
_Avoid_: Last login / "Sist innlogget" — misleading because the 400-day session cookie means authentication rarely happens.

**Chat** (`/chat`, shown as "Prat"):
The one shared conversation that doesn't belong to an event. Only for members. It's a single stream of messages, where a reply quotes another message, unlike the posts in an event, which each have their own list of replies.

## Relationships

- A **User** links one or more **External Users**; one is the primary identity.
- **Last seen** belongs to an **External User**, updated as a side effect of activity, not authentication.

## Flagged ambiguities

- "last login" was used to mean "last time the user was active." Resolved: the concept is **Last seen** (activity), distinct from authentication, which is now rare due to the 400-day session cookie.
