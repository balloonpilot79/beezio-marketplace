export const SIGNUP_GUIDE_LAUNCHED_AT = Date.parse('2026-11-24T21:14:00Z');
export const WELCOME_SUPPORT = 'support@beezio.co';

export type SignupGuideAudience = 'business' | 'shopper';

type WelcomeStep = {
  heading: string;
  instructions: string[];
  action: string;
  path: string;
};

const referralInstructions = [
  'Copy your personal referral link to invite shoppers, sellers, or affiliates. You can earn referral rewards when people you refer make qualifying purchases or sales.',
  'When you share an invite, let people know you may earn a reward.',
];

export const signupWelcomeGuides: Record<SignupGuideAudience, {
  subject: string;
  intro: string;
  dashboard: string;
  steps: WelcomeStep[];
}> = {
  shopper: {
    subject: 'Welcome to Beezio | Shop local and discover what’s nearby',
    intro: 'Beezio is a local marketplace and business directory. Find independent businesses, check what’s happening nearby, and shop from sellers across the country.',
    dashboard: '/account',
    steps: [
      {
        heading: 'Choose your shopping area',
        instructions: [
          'On the homepage, select your state and add a city or ZIP code for nearby results. Switch between Local, Statewide, and Nationwide as you browse.',
          'Use the Business Directory to find shops, restaurants, and service providers. Open a business page to see its public details and anything it offers on Beezio.',
        ],
        action: 'Choose your area',
        path: '/',
      },
      {
        heading: 'Find deals and upcoming events',
        instructions: [
          'Check Today’s Deals, Featured Business, and Upcoming Events on the homepage. Tap a business card to open its page.',
          'Where available, browse Restaurant Specials and Book Local Services. Check the special’s redemption window or the service’s open appointment times before ordering.',
        ],
        action: 'Browse Direct Deals',
        path: '/deals',
      },
      {
        heading: 'Shop and manage your orders',
        instructions: [
          'Check the price, availability, and delivery or redemption details before checking out through Beezio.',
          'Open Orders in your account for receipts, available tracking, and eligible digital downloads. Send your order number to Beezio Support when you need help.',
        ],
        action: 'Open Orders',
        path: '/account?tab=orders',
      },
      {
        heading: 'Invite someone through Refer & Earn',
        instructions: ['Open Refer & Earn in your account.', ...referralInstructions],
        action: 'Open Refer & Earn',
        path: '/account?tab=ambassador',
      },
    ],
  },
  business: {
    subject: 'Welcome to Beezio | Set up your local business page',
    intro: 'Start with your free Beezio page. Use it to help customers find your business, list what you sell, or build a storefront with eligible offers from other sellers.',
    dashboard: '/business',
    steps: [
      {
        heading: 'Set up your page and directory listing',
        instructions: [
          'Open Customize My Store to add your name, branding, and photos. Save your changes and use View My Store to check your page.',
          'If you run a business customers can visit or hire, open Edit business directory. Add your category and service area, select Publish this business in the directory, then save. Affiliate-only participants can have a storefront of their own. Directory listings are for businesses that qualify on their own.',
        ],
        action: 'Customize My Store',
        path: '/store-builder',
      },
      {
        heading: 'Add what your business offers',
        instructions: [
          'Sellers can list physical products or digital downloads. Set what you want to receive, choose whether affiliates can promote the listing, and review the itemized customer price before publishing.',
          'Use Set up your type of business in the store builder to add service listings, a digital menu, restaurant specials, or upcoming events. Eligible services and restaurant specials go through review before shoppers can book or order them.',
        ],
        action: 'Open your Business Center',
        path: '/business',
      },
      {
        heading: 'Promote a deal or featured placement',
        instructions: [
          'Open Promotions to schedule a daily deal or a featured business placement. Add the offer details, location, dates, and a photo so shoppers can see what you’re promoting.',
          'For a product customers can purchase directly, use Create a Direct Deal in the store builder.',
        ],
        action: 'Open Promotions',
        path: '/business/promotions',
      },
      {
        heading: 'Find affiliate offers',
        instructions: [
          'Open Find affiliate offers in the Business Center. The Affiliate Marketplace is available to signed-in affiliates, with Local, Statewide, and Nationwide browsing.',
          'Check the seller’s commission before choosing Add to my store or Copy tracked link. You can earn on qualifying sales credited to your link. The original seller fulfills their orders. Disclose that you may earn a commission when you share.',
        ],
        action: 'Find affiliate offers',
        path: '/affiliate/products',
      },
      {
        heading: 'Share your Referral Program link',
        instructions: [
          'Open Referral Invite Tools in the Business Center. Use the Referral Print Kit if you want cards or flyers with your own signup QR code.',
          ...referralInstructions,
        ],
        action: 'Open Referral Invite Tools',
        path: '/business/invites',
      },
      {
        heading: 'Manage your orders, earnings, and payouts',
        instructions: [
          'Use Orders to manage your own sales and fulfillment. Open Financials to see your seller, affiliate, and referral earnings, payout status, and PayPal setup.',
        ],
        action: 'Open Financials',
        path: '/business?tab=financials',
      },
    ],
  },
};
