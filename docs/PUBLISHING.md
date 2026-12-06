# Publishing to the app stores

A checklist for putting HoleWatch on Google Play and the Apple App Store. Store fees and policies change, so check each store's current pages before paying or submitting.

Suggested order: GitHub Release (APK) first, then Google Play, then iOS if people ask for it.

## Decide first: who publishes it

You can publish under a personal account or under a company. This choice is hard to undo, so make it before you create any store account.

| | Personal | Company |
|---|---|---|
| Name shown on the store | Your legal name (Apple always shows it; Google shows the developer name) | The company name |
| Apple requirements | $99/year, identity check | $99/year, a registered legal entity, a D-U-N-S number, a website and an email on the company's domain, and someone with authority to sign |
| Google requirements | $25 once, identity check, and new personal accounts have had to run a closed test with a minimum number of testers before going to production (check the current rule) | $25 once, a D-U-N-S number and verification of the organization |
| Public contact details | May be shown (see the trader note) | The company's address, email and phone may be shown |

Points to weigh if you use a company:

- **Pi-hole's trademark rules.** Pi-hole's fair-use rules for its name say the use must have no commercial purpose and no commercial offering of Pi-hole under the same domain. A free, ad-free app from a company can still look commercial. Keep the app free, with no ads, no paid upgrade and no promotion of the company's services inside the app or its listing. If in doubt, ask for written approval at the address on Pi-hole's [developer page](https://pi-hole.net/developing-apps-for-pi-hole/) before you submit.
- **Who holds the copyright.** `LICENSE` names the current copyright holder. If the company publishes the app, decide whether the company or you personally owns the code, and keep the license line consistent with that. If you built it for or with an employer or the company, check any IP-assignment terms.
- **Linking identities.** A store listing links to your website, privacy policy and source repository. Publishing under a company ties the project to that company's public record. Decide how much connection you want between the company, your GitHub account and the app.
- **EU "trader" rules.** To distribute in the EU, both stores ask whether you are a trader and may publicly show your address, phone and email. A company will usually count as a trader. Use a business address and email you're happy to have public.

## The app ID is permanent

`com.holewatch.app` is set in `app.json` as the iOS bundle identifier and the Android package name. After you publish, it can't be changed without publishing a new app. If you publish under a company, consider an ID based on a domain you control, and decide now.

## Both stores

- [ ] Developer account created (see the table above)
- [ ] Privacy policy published at a public URL. A draft is in [PRIVACY.md](PRIVACY.md); fill in the placeholders
- [ ] Store listing: name, short and long description, icon, screenshots in each required size, category and a content rating
- [ ] Description says the app is third-party, and avoids "official" and both products' logos
- [ ] Data disclosure form completed ("Data safety" on Google Play, "App privacy" on Apple). For this app the truthful answer is that no data is collected
- [ ] A way for reviewers to test: reviewers have no Pi-hole or AdGuard Home, so provide a reachable demo server, with its address and credentials in the review notes, or a screen recording
- [ ] Version number set, and the release notes written
- [ ] Support contact: a public email or issue tracker link

## Google Play

- [ ] Build an Android App Bundle (`.aab`) with EAS Build, using the `production` profile
- [ ] Keep the signing setup safe. Google Play App Signing holds the final key; keep your upload key backed up and never commit it
- [ ] Target API level is current enough for Play's requirement
- [ ] Complete the app content declarations and the Data safety form
- [ ] Explain plain-HTTP traffic if asked: servers on a home network can't have a public certificate
- [ ] Run the closed test first if your account type requires it

## Apple App Store

- [ ] Build in the cloud with EAS Build, so no Mac is needed, and upload with `eas submit`
- [ ] Add `NSLocalNetworkUsageDescription` in `app.json` (`ios.infoPlist`) with a plain explanation, for example "HoleWatch connects to your Pi-hole or AdGuard Home on your home network." It isn't set yet
- [ ] Be ready to justify `NSAllowsArbitraryLoads`, currently set to `true`. It is needed for plain-HTTP addresses that aren't local, such as Tailscale host names. Apple may ask why; the explanation is that users run their own servers without public certificates
- [ ] Test through TestFlight with a few people. iOS builds aren't regularly tested in this project
- [ ] Reviewer access: the demo server or recording mentioned above is the main approval risk, because the app does nothing useful without a server

## Before the first release

- [ ] Merge all open changes and confirm `main` builds
- [ ] Test the build on a real phone against a real Pi-hole and a real AdGuard Home
- [ ] Check the build for anything personal: the EAS project owner, the package name, and local paths or secrets
- [ ] Tag the release (for example `v0.1.0`) and mark early releases as pre-releases
