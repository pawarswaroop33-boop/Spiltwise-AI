/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SampleScenario {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  badge: string;
  participants: string[];
  rawText: string;
}

export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'goa-trip',
    title: 'Goa Weekend Trip',
    subtitle: '5 friends • Airbnb, beach shacks, scooty rentals & club entry',
    icon: 'Palmtree',
    badge: 'Popular',
    participants: ['Arjun', 'Priya', 'Rahul', 'Sneha', 'Vikram'],
    rawText: `🌴 Goa Weekend Trip 2026 - Master Bill Notes
[UPI: arjun.kumar@okaxis, priya99@ybl, vikram.v@paytm]
Organizers: Arjun (+91 98765 43210) & Priya (+91-98234-56789)

1. Arjun paid 14500 for Beachfront Airbnb stay (split all 5)
2. Priya paid 3200 for Baga beach shack dinner (Rahul was absent - felt sick)
3. Vikram paid 2500 for 3 Scooty rentals & petrol (split all 5)
4. Sneha paid 1800 for cocktails & beer at Curlies (veg/non-drinker Priya only had lemonade: Priya share 200, rest split remaining 1600 between Arjun, Rahul, Sneha, Vikram)
5. Arjun paid 1200 for scuba diving photos & video memory drive (split all 5)
6. Rahul paid 4000 for Tito's Club VIP table entry (Rahul, Vikram, Arjun only - Priya and Sneha went to night flea market)
7. Priya paid 650 for morning breakfast at Infantaria (split all 5)

Notes: Bank Txn Ref: UTR: 329182910291 via HDFC Bank A/C: 50100234918201`,
  },
  {
    id: 'pune-flatmates',
    title: 'Pune 4-Flatmate Monthly Bills',
    subtitle: '4 flatmates • Rent, cook, 300Mbps WiFi & AC room electricity',
    icon: 'Home',
    badge: 'Monthly',
    participants: ['Rohan', 'Ananya', 'Kabir', 'Divya'],
    rawText: `🏠 Silver Oak Apt 402 - November Flat Expenses
Flatmate Contacts:
- Rohan: rohan.deshmukh@okhdfcbank (+91 99887 76655)
- Ananya: ananya.iitb@upi
- Kabir: kabir.sharma@axl (+91 91234 56789)
- Divya: divya.k@okaxis

Monthly Ledger:
1. Rohan paid 36000 for Master Rent to Owner (split equally among all 4)
2. Ananya paid 6000 for Cook aunty salary & maid (split all 4)
3. Kabir paid 1299 for Airtel Xstream 300 Mbps fiber WiFi (split all 4)
4. Divya paid 3400 for MSEDCL electricity bill (Special rule: Master bedroom AC used only by Kabir and Divya - split between Kabir and Divya only)
5. Rohan paid 2200 for Nature's Basket weekly groceries & olive oil (split all 4)
6. Ananya paid 840 for Country Delight daily milk & curd subscription (Kabir is lactose intolerant - split Rohan, Ananya, Divya)

Bank Ref: IMPS: 412093849182 | Society A/C: 98127391829`,
  },
  {
    id: 'college-fest',
    title: 'College Fest Outing',
    subtitle: 'Symposium team • Uber cabs, flex banners, veg/non-veg pizza & stationery',
    icon: 'GraduationCap',
    badge: 'Team',
    participants: ['Aman', 'Tanvi', 'Kunal', 'Riya'],
    rawText: `🎓 TechKriti College Fest Organizing Committee
Contact: team.lead@fest-symposium.org | Ph: +91 94123 45678
UPI Coordinator: aman.tech@ybl

Day 1 & Day 2 Expenses:
1. Aman paid 1850 for Uber XL cab to event venue (split all 4)
2. Tanvi paid 2400 for Flex vinyl banners & stall posters (split all 4)
3. Kunal paid 1600 for Domino's Pizza order (veg only paneer pizza ₹600 split Tanvi & Riya; non-veg chicken pizza ₹1000 split Aman & Kunal)
4. Riya paid 750 for ID badges, lanyards and marker stationery (split all 4)
5. Aman paid 920 for CCD cold coffee and snacks for judges (split all 4)

Receipt: Txn# 918237491823 | UTR: 881920391820`,
  },
];
