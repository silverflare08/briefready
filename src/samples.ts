export interface SampleRequest {
  id: string;
  label: string;
  tag: string;
  description: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'bakery',
    label: 'Bakery website',
    tag: 'Medium',
    description: 'Mixed facts, an exclusion, vague words, and an unmatched sentence.',
    text: "Need a simple 5-page bakery site with an online menu, no blog, launch ASAP. Grandma's recipes should feel special.",
  },
  {
    id: 'vague',
    label: 'Vague startup pitch',
    tag: 'Vague',
    description: 'Very little concrete scope — tests vague flags and missing fields.',
    text: 'Hey, build a modern, clean and fast website for our startup. Cheap budget, need it quickly!',
  },
  {
    id: 'detailed',
    label: 'Cafe ordering app',
    tag: 'Detailed',
    description: 'Includes deadline, budget, content owner, exclusions, and done criteria.',
    text: 'We need a 4-page web app for our cafe with online menu, booking, and contact form. We do not need a login or blog. I will provide the text and photos. Budget is Rs. 45,000 and launch by 15 May. Done when all pages work on mobile and the contact form sends email.',
  },
  {
    id: 'hinglish',
    label: 'Hinglish WhatsApp chat',
    tag: 'Edge case',
    description: 'Real-world Hinglish urgency, conflicting deadlines, and emoji.',
    text: 'Hi bhai! Make a modern mobile app 🚀 for our gym with payments and login, bina blog ke. Sasta budget hai, jaldi chahiye. Launch by Friday. Actually need it within 2 weeks. Members ko easy lagna chahiye.',
  },
];
