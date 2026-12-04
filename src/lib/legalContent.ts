export interface LegalTopic {
  id: string;
  titleEn: string;
  titleSw: string;
  paragraphs: string[];
}

export const LEGAL_EFFECTIVE_DATE = 'December 4, 2026';
export const LEGAL_VERSION = 'v2.4-2026-TZ';

export const TERMS_AND_CONDITIONS_TOPICS: LegalTopic[] = [
  {
    id: 'tc-intro',
    titleEn: 'Introduction, Binding Agreement, and Platform Scope',
    titleSw: 'Utangulizi, Mkataba wa Kisheria, na Wigo wa Jukwaa',
    paragraphs: [
      'These Terms and Conditions form a complete and legally binding agreement between you as an individual player and VieBet Gaming Limited, the operator of the VieBet digital virtual sportsbook, jackpot pool, and provably-fair casino platform operating in accordance with the regulatory framework of the United Republic of Tanzania under Gaming Board of Tanzania License References SBI00013049677294 and DCI02764892664. Whenever you visit our website or Progressive Web App, sign in through Google Authentication, complete your registration profile, submit a Tanzanian mobile money phone number, browse match odds, load a booking code, place any wager, enter a jackpot pool, play Crash or Heads and Tails, or request a deposit or withdrawal through Malipo PayWay, you confirm that you have read every paragraph of these Terms together with our Privacy Policy and unconditionally agree to abide by them.',
      'If you disagree with any obligation, rule, statutory tax deduction, verification procedure, or limitation stated anywhere in these Terms, you must immediately stop using VieBet, refrain from completing registration, and avoid initiating any financial transaction or wager on the platform. Your continued access to any part of the service constitutes ongoing acceptance of the current version of these Terms.',
      'VieBet reserves the right to revise, expand, clarify, or update these Terms whenever necessary to comply with changes in Tanzanian gaming legislation, tax directives, anti-money laundering standards, telecom network rules, or technical security upgrades. Whenever material changes occur, we publish the revised text in full on this page along with an updated effective date and version stamp so every user can review the complete governing text at any time.',
    ],
  },
  {
    id: 'tc-simulation',
    titleEn: 'One Hundred Percent Computer-Simulated Virtual Sports and Games',
    titleSw: 'Taarifa Rasmi ya Michezo ya Kompyuta na Matokeo ya Kielektroniki',
    paragraphs: [
      'Every league, tournament, club, athlete, fixture schedule, kickoff time, live match clock, live scoreline, ball possession percentage, shot count, card event, match commentary, standings table, jackpot draw, Crash multiplier flight path, and coin flip outcome displayed anywhere on VieBet is one hundred percent computer-simulated. VieBet does not claim affiliation with, sponsorship by, or live broadcast rights from real-world sports federations, professional clubs, or stadium organizers, and all league and team names exist strictly inside our deterministic virtual simulation engine.',
      'Before each virtual fixture kicks off, our server engine generates a confidential deterministic simulation seed and publishes its cryptographic SHA-256 hash commitment publicly. Once the simulated match reaches full time, the original seed and final result hash become publicly inspectable through the Match Center. Because the entire match script is locked by cryptographic hash prior to kickoff, neither players nor staff nor administrators can alter goals, cards, or final scores while a fixture is in progress.',
      'Because every match is simulated on our servers rather than played in physical stadiums, real-world events such as rain delays, stadium blackouts, travel disruptions, or real-world player transfers do not affect VieBet fixtures. Once a simulated match finishes its allotted duration and publishes its final scoreline, the result is final and irrevocable for all open sportsbook tickets and jackpot rounds.',
    ],
  },
  {
    id: 'tc-eligibility',
    titleEn: 'Eligibility, Strict Eighteen-Plus Age Requirement, and Jurisdiction',
    titleSw: 'Sifa za Mshiriki, Sheria ya Umri wa Miaka 18+, na Mamlaka',
    paragraphs: [
      'Participation on VieBet is strictly limited to natural persons who are at least eighteen years of age, or the legal age of majority under applicable law if higher. Underage gambling is an offense under Tanzanian law, and VieBet maintains zero tolerance toward minors attempting to register, deposit, or place bets using their own details or the phone number or Google account of an adult relative or acquaintance.',
      'We conduct automated and manual compliance checks covering verified Google email credentials, Tanzanian mobile money registration details, and account behavior patterns. At any point, particularly prior to processing a large payout or reviewing flagged activity, VieBet may require you to provide valid government-issued photo identification such as a National Identification Authority card, valid passport, or Tanzanian driver license alongside proof of mobile wallet ownership.',
      'If any account is discovered to belong to someone under eighteen years of age, VieBet will immediately suspend and permanently terminate the account, void every unsettled ticket, forfeit all promotional bonuses or unverified winnings, and handle any remaining verifiable principal strictly in compliance with Gaming Board of Tanzania directives. Furthermore, you confirm that accessing VieBet is lawful from your physical location and that you act exclusively in your personal capacity rather than as an agent for syndicates, automated betting bots, or commercial third parties.',
    ],
  },
  {
    id: 'tc-account',
    titleEn: 'Account Registration, Security Responsibilities, and One-Account Rule',
    titleSw: 'Usajili wa Akaunti, Usalama wa Mtumiaji, na Sheria ya Akaunti Moja',
    paragraphs: [
      'Opening a VieBet account requires authenticating through verified Google Sign-In and completing your player profile with your display name, an active Tanzanian mobile telephone number capable of sending and receiving mobile money via Malipo PayWay, an optional referral code if invited by a friend, and an affirmative acceptance of our age confirmation and legal terms. Incomplete registrations cannot hold cash balances or place wagers.',
      'Each person may hold only one single VieBet account. Registering or operating multiple accounts using alternate email addresses, secondary SIM cards, shared devices, or coordinated family identities to claim multiple welcome bonuses, bypass betting limits, or exploit referral payouts is strictly prohibited. Whenever multi-accounting is detected, VieBet reserves the authority to freeze linked accounts, cancel promotional rewards, void duplicate entries, and permanently close offending profiles.',
      'You are solely responsible for safeguarding access to your Google account, your smartphone, your browser sessions, and your mobile money PIN. Every wager submitted, cash out triggered, or withdrawal initiated while signed into your verified session is legally treated as having been authorized directly by you. You must also ensure your registered phone number stays accurate in your account profile so Malipo PayWay transfers and account security notifications reach the rightful recipient.',
    ],
  },
  {
    id: 'tc-wallet-deposits',
    titleEn: 'Unified Wallet Currency and Malipo PayWay Deposits',
    titleSw: 'Pochi Moja ya Sarafu ya TSH na Amana Kupitia Malipo PayWay',
    paragraphs: [
      'Every balance, stake, bonus, jackpot pool, casino payout, and withdrawal on VieBet operates exclusively in Tanzanian Shillings. Rather than locking bonus funds inside complicated rollover cages or confusing separated wallets, VieBet maintains a unified wallet balance architecture where confirmed mobile money deposits, settled sports winnings, casino payouts, welcome bonuses, referral rewards, and administrative gifts credit cleanly into your single spendable wallet balance.',
      'Online deposits are processed exclusively through our authorized payment gateway partner Malipo PayWay, supporting Airtel Money, Vodacom M-Pesa, Tigo Pesa, and Halopesa across Tanzania. When you enter your mobile number, our payment interface identifies your mobile network operator automatically, or lets you switch to another network if you use ported numbers. The minimum deposit per transaction is one thousand Tanzanian Shillings and the maximum single deposit is two million Tanzanian Shillings. Standard mobile network operator transaction charges set by your telecom provider may apply when confirming the payment prompt.',
      'Upon submitting a deposit, VieBet generates a unique server transaction reference and opens the Malipo PayWay checkout workflow while listening continuously for gateway confirmation. Your VieBet wallet balance is credited strictly and automatically only after Malipo PayWay confirms completed receipt of funds via cryptographically verified server callback or gateway status verification. Any fraudulent chargeback, reversed mobile money transfer, or payment recall initiated after funds have been wagered will result in immediate account suspension, recovery of owed amounts, and escalation to Malipo PayWay and relevant legal authorities.',
    ],
  },
  {
    id: 'tc-withdrawals',
    titleEn: 'Withdrawals, Verification Queue, and Anti-Money Laundering Standards',
    titleSw: 'Kutoa Pesa, Ukaguzi wa Uidhinishaji, na Sheria za Fedha',
    paragraphs: [
      'Registered players may request withdrawals directly to a valid Tanzanian mobile money number starting from a minimum of two thousand Tanzanian Shillings up to a maximum of two million Tanzanian Shillings per request, subject to holding sufficient available wallet balance at the moment of submission. Once submitted, the requested amount is deducted and held securely in pending payout status while routed to Malipo PayWay processing.',
      'To uphold anti-money laundering and counter-terrorist financing obligations mandated under Tanzanian law, VieBet reserves the right to review withdrawal requests prior to release. Compliance checks confirm that the receiving mobile number matches verified player records, that deposited funds experienced genuine wagering activity rather than pass-through laundering, and that no abusive multi-accounting or system exploitation occurred.',
      'If a withdrawal cannot be delivered due to an inactive mobile wallet, telecom downtime, or compliance rejection, the entire reserved sum is automatically restored to your VieBet wallet balance accompanied by a clear entry in your Transaction History ledger. VieBet does not act as a deposit-taking commercial bank and does not pay interest on balances held inside player wallets.',
    ],
  },
  {
    id: 'tc-sportsbook',
    titleEn: 'Sportsbook Markets, Stake Limits, and Bet Placement Rules',
    titleSw: 'Kanuni za Kubeti Michezo, Dau la Chini, na Aina za Mikeka',
    paragraphs: [
      'You may wager on Single tickets containing one selection, Multiple or Express accumulators combining between two and twenty selections across separate fixtures, or System tickets combining three or more selections into multi-leg combinations. The minimum stake across every sportsbook ticket is one hundred Tanzanian Shillings. Within any single ticket, only one market outcome may be selected per match to prevent contradictory self-hedging; tapping a different outcome inside a fixture already present on your slip replaces the earlier pick automatically.',
      'Once you review your stake, expected return, bonus tier, and net payout on the full-screen confirmation page and confirm placement, VieBet deducts the stake from your balance, records an immutable ticket record with a unique reference number, and publishes an anonymized copy to the public verification ledger. Confirmed bets cannot be cancelled or altered by the user, except where live Cash Out or Partial Cash Out offers become available prior to settlement.',
      'Odds on upcoming and live virtual matches move dynamically in response to elapsed match time and in-game simulation events. If prices shift between the moment you tap an outcome and the moment you confirm the bet, you may choose whether to accept updated prices automatically or review and confirm the revised price manually. Fixtures that become suspended during critical match phases or reach full time cannot accept fresh wagers and must be removed from an unplaced betslip before confirmation.',
    ],
  },
  {
    id: 'tc-bonus-tax',
    titleEn: 'Multi-Bet Win Bonus and Statutory Twelve Percent Withholding Tax',
    titleSw: 'Bonasi ya Ushindi hadi 1250% na Kodi ya Zuio ya Asilimia 12',
    paragraphs: [
      'Express and Multiple sportsbook tickets containing three or more qualifying winning selections receive an automatic progressive Win Bonus added to net winnings, starting at three percent for three winning legs and climbing steadily up to one thousand two hundred and fifty percent on maximum-leg winning accumulators. If any individual fixture on a multi-bet is declared void and settled at odds of one point zero zero, the Win Bonus tier recalculates solely on the remaining active winning legs, and no Win Bonus applies if fewer than three winning selections remain.',
      'In strict compliance with statutory gaming taxation laws of the United Republic of Tanzania, a twelve percent withholding tax is deducted automatically from net winnings on winning wagers. Every betslip displays the complete calculation transparently before you confirm your stake, showing combined odds, expected win, applicable Win Bonus amount, statutory twelve percent tax deduction, and exact net payout rounded to the nearest whole Tanzanian Shilling.',
    ],
  },
  {
    id: 'tc-cashout',
    titleEn: 'Early Cash Out and Partial Cash Out Settlement',
    titleSw: 'Kanuni za Cash Out Kamili na Cash Out ya Sehemu',
    paragraphs: [
      'Where offered on eligible active pending tickets, Cash Out allows you to settle a bet early for a live calculated payout before all remaining fixtures conclude, while Partial Cash Out allows you to withdraw between twenty percent and eighty percent of the quoted offer immediately while keeping the remaining proportional stake running until final full-time settlement.',
      'Every Cash Out valuation depends dynamically on live match clocks, current scores, and the remaining legs on your ticket, so availability is never guaranteed across every moment of a fixture. Each generated offer carries a cryptographically signed server quote valid for twenty-five seconds. If a goal, red card, market suspension, or match whistle occurs while your request is in transit, the server rejects the stale quote safely so you can inspect the refreshed offer. Once a full Cash Out succeeds, the ticket closes permanently as cashed out and subsequent match results do not alter your payout.',
    ],
  },
  {
    id: 'tc-casino',
    titleEn: 'Provably Fair Casino Games and Jackpot Pools',
    titleSw: 'Michezo ya Kasino na Sheria za Michezo ya Jackpot',
    paragraphs: [
      'In Crash and Aviator rounds, our server commits to the round multiplier outcome using a published SHA-256 hash prior to takeoff. You may manually cash out at any rising multiplier before the aircraft flies away or set an automatic cashout target prior to round lock. Successful cashouts multiply your stake by the exact locked multiplier, whereas failing to cash out before the crash point forfeits that round stake. Because real-time Crash rounds depend on strict server timestamps, VieBet cannot compensate for local mobile data latency, battery throttling, or browser freezes, and players are strongly encouraged to configure Auto-Cashout safeguards.',
      'Instant games such as Heads and Tails operate within minimum stakes of one hundred Tanzanian Shillings and maximum stakes of two million Tanzanian Shillings using cryptographically secure server randomness with immediate settlement into your unified wallet balance.',
      'Jackpot competitions invite players to predict full-time match outcomes across a curated set of virtual fixtures for a fixed entry fee, with every valid ticket contributing to the growing public prize pool. When every fixture in the round finishes, payouts distribute across qualifying prize tiers, and any top-tier tie divides the grand pool equally among all winning tickets.',
    ],
  },
  {
    id: 'tc-promos-codes',
    titleEn: 'Promotions, Referral Rewards, Booking Codes, and Ticket Verification',
    titleSw: 'Matangazo, Zawadi za Kualika Marafiki, Namba za Mkeka, na Uhakiki',
    paragraphs: [
      'Eligible newly registered players making their first confirmed deposit via Malipo PayWay qualify for a one-time First Deposit Welcome Bonus subject to one claim per individual, device, and phone number. Players may also invite friends using their personal referral code inside Promos & Referrals to earn referral bonuses once invited friends complete registration and qualifying activity. Self-referrals, circular referral rings, or artificial account farms lead to immediate clawback of rewards and permanent suspension.',
      'Booking Codes enable players to save unplaced selections or share betslip links effortlessly across messaging apps and social channels. Opening a shared betslip link or loading a Booking Code populates your betslip automatically with current live odds for fixtures that have not yet kicked off or finished without revealing any private identity details of the sender.',
    ],
  },
  {
    id: 'tc-conduct-liability',
    titleEn: 'Prohibited Conduct, Palpable Errors, Responsible Gaming, and Governing Law',
    titleSw: 'Ulinzi wa Mfumo, Makosa ya Kiufundi, Kamari Salama, na Sheria',
    paragraphs: [
      'Users are strictly prohibited from attempting to reverse-engineer client or server code, automate scraping, overwhelm endpoints, bypass Firebase security rules, tamper with payment callbacks, or forge server-signed quotes. While VieBet uses deterministic automated pricing, if a manifest technical error displays patently impossible odds, accepts a wager after an event has already concluded, or duplicates a wallet credit due to network retries, VieBet reserves the right to void affected bets at unit odds or correct the ledger entry to reflect accurate balances.',
      'Betting and virtual casino entertainment are strictly recreational activities and must never be viewed as reliable income, debt relief, or financial investment. Only wager disposable entertainment funds that you can afford to lose, avoid chasing past losses, and step away whenever play ceases to be enjoyable. You may request temporary cooling-off periods or permanent self-exclusion at any time by contacting our twenty-four-hour support team.',
      'All VieBet brand marks, user interfaces, visual assets, and simulation software remain the exclusive intellectual property of VieBet Gaming Limited. To the fullest extent permitted by law, VieBet liability for any disputed ticket or transaction is capped at the stake wagered or transaction value concerned. These Terms are governed exclusively by the laws of the United Republic of Tanzania, including the Gaming Act Cap. 41, and any unresolved dispute raised within fourteen days of settlement may be referred to the Gaming Board of Tanzania.',
    ],
  },
];

export const PRIVACY_POLICY_TOPICS: LegalTopic[] = [
  {
    id: 'pp-commitment',
    titleEn: 'Our Privacy Commitment and Scope of Data Protection',
    titleSw: 'Ahadi Yetu ya Faragha na Wigo wa Ulinzi wa Data',
    paragraphs: [
      'VieBet Gaming Limited respects your personal privacy and treats the confidentiality, integrity, and isolation of player data as foundational to operating a trusted digital sportsbook and casino platform. This Privacy Policy describes completely and transparently what information we collect, why we need each piece of data, how it is separated and encrypted across our servers, when essential infrastructure partners process it, and the rights you hold over your personal records.',
      'This Privacy Policy applies whenever you browse VieBet on desktop or mobile browsers, install our Progressive Web App, sign in through Google Authentication, complete onboarding, interact with customer support, or initiate deposits and withdrawals through Malipo PayWay. By registering or continuing to use our services, you acknowledge and consent to the practices explained throughout these paragraphs in accordance with the Tanzania Personal Data Protection Act and applicable digital security standards.',
    ],
  },
  {
    id: 'pp-collection',
    titleEn: 'Personal, Financial, Gameplay, and Technical Data We Collect',
    titleSw: 'Taarifa Binafsi, za Fedha, za Michezo, na za Kiufundi Tunazokusanya',
    paragraphs: [
      'When you authenticate using Google Sign-In, we receive your unique Firebase user identifier, your verified email address, your email verification flag, your Google display name, and your optional profile avatar link. VieBet never receives, views, or stores your Google account password at any time.',
      'During account registration and subsequent profile updates, we collect your chosen VieBet display name, your Tanzanian mobile phone number used for telecom network identification and Malipo PayWay payments, and any optional referral code you enter or share. We also record your explicit timestamped confirmation that you are eighteen or older and have accepted our legal policies.',
      'Whenever you deposit, withdraw, receive a welcome bonus, earn a referral reward, or place a bet, our financial and gameplay ledgers store transaction references, Malipo PayWay confirmation identifiers, withdrawal statuses, ticket selections, odds, Win Bonus calculations, statutory twelve percent withholding tax amounts, Cash Out histories, Crash casino rounds, Coin Flip seeds, and Jackpot predictions. Alongside these records, we store non-intrusive preference settings such as your chosen English or Swahili language, light or dark theme preference, and sound effect toggle.',
    ],
  },
  {
    id: 'pp-isolation',
    titleEn: 'Strict Isolation of Private Identity and Zero-PII Ticket Verification',
    titleSw: 'Utenganishaji wa Taarifa Nyeti na Uhakiki wa Tiketi Bila Kufichua Utambulisho',
    paragraphs: [
      'VieBet implements strict architectural separation between non-sensitive public metadata and private financial or contact records inside Google Cloud Firestore. Your verified email address, mobile telephone number, wallet balance, bonus ledger, deposit references, and withdrawal phone details live inside isolated private subcollections protected by authenticated ownership checks so other players can never read your contact details or balance.',
      'Whenever you share a betslip link or generate a downloadable winning ticket image, shared bet records display strictly the match selections, odds, stake, potential or settled payout, and match outcomes. Your name, Google email address, phone number, and internal user identifier are stripped out completely and are never exposed on shared links.',
    ],
  },
  {
    id: 'pp-purpose',
    titleEn: 'How and Why We Process Your Information',
    titleSw: 'Jinsi na Sababu za Kutumia Taarifa Zako Binafsi',
    paragraphs: [
      'We process your authentication credentials, phone number, and ledger history primarily to deliver the core VieBet platform experience: creating and securing your account, recording and settling virtual sportsbook bets accurately, computing Win Bonuses and statutory twelve percent withholding deductions, crediting Crash and Jackpot payouts, and preserving your full betting and transaction history across devices.',
      'We also use your phone number and transaction references to initiate real-time mobile money prompts and receive automatic confirmation callbacks from Malipo PayWay so your wallet credits without manual intervention, as well as to route requested withdrawals back to your verified mobile wallet. In addition, we process account activity data to enforce the eighteen-plus legal age restriction, prevent duplicate bonus abuse, uphold anti-money laundering controls, fulfill Gaming Board of Tanzania regulatory reporting obligations, and send timely notifications about settled tickets and completed payments.',
    ],
  },
  {
    id: 'pp-sharing',
    titleEn: 'Payment Partners, Infrastructure Sub-Processors, and Zero Data Selling',
    titleSw: 'Watoa Huduma wa Malipo, Miundombinu, na Kutouza Taarifa Zako',
    paragraphs: [
      'VieBet never sells, leases, rents, or trades your phone number, email address, betting history, or personal profile to third-party advertisers, spam brokers, or telemarketing agencies. We do not embed invasive cross-site advertising surveillance trackers across our sportsbook or casino pages.',
      'To operate the service reliably, strictly necessary data is processed only by authorized infrastructure partners bound by confidentiality and security obligations. Specifically, Google Cloud and Firebase host authenticated user sessions and encrypted Firestore databases, while Malipo PayWay and connected Tanzanian mobile network operators including Airtel Money, Vodacom M-Pesa, Tigo Pesa, and Halopesa process the mobile money deposits and withdrawal disbursements that you explicitly request. We will only disclose records to external authorities when legally compelled by a valid Tanzanian court order, Gaming Board of Tanzania regulatory inspection, or Financial Intelligence Unit mandate.',
    ],
  },
  {
    id: 'pp-storage-security',
    titleEn: 'Browser Storage, Cryptographic Protection, Retention, and Your Privacy Rights',
    titleSw: 'Hifadhi ya Kivinjari, Usalama wa Usimbaji Fiche, Muda wa Kuhifadhi, na Haki Zako',
    paragraphs: [
      'Our web and Progressive Web App interface uses minimal local browser storage strictly for functional essentials including keeping your selected English or Swahili interface language, remembering your theme and sound settings, caching offline app assets, and preserving your Firebase authentication session safely.',
      'All communication between your device, our Express application server, Malipo PayWay, and Cloud Firestore travels over HTTPS TLS encryption. Incoming Malipo PayWay webhook notifications are verified using HMAC-SHA256 cryptographic signatures and timing-safe checks before any wallet credit authorization is generated, while virtual match outcomes and Cash Out quotes are protected by server-side cryptographic commitments and HMAC signing keys.',
      'We retain your account profile, bet tickets, and financial ledger records for as long as your account remains active and subsequently for the mandatory statutory archival period—typically five to seven years—required under Tanzanian gaming taxation and anti-money laundering legislation, after which personal identifiers are securely deleted or irreversibly anonymized.',
      'You hold clear rights over your personal information. At any time, you can review your complete profile, bet slips, and unified transaction ledger inside My Account, My Bets, and Transaction History, and you can update your display name or registered mobile number directly in your account settings. Subject to settling open bets and meeting mandatory financial retention laws, you may also request account closure and erasure of non-statutory personal data by contacting our twenty-four-hour Customer Support and Data Protection Desk inside the application.',
    ],
  },
];
