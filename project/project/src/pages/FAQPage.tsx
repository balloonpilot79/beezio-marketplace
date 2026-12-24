import React from 'react';
import { Link } from 'react-router-dom';
import { getPartnerLabel, getPartnerProgramLabel } from '../utils/processorSafeCopy';
import PayoutTimingNotice from '../components/PayoutTimingNotice';

const faqSections = [
  {
    title: 'General',
    faqs: [
      {
        question: 'What is Beezio?',
        answer:
          'Beezio connects local shops, restaurants, deals and events with shoppers, and gives independent businesses a storefront where they can sell locally or nationwide.'
      },
      {
        question: 'How do I create an account?',
        answer:
          'Create a shopper account for purchases, or a free business account for your business page, storefront and local promotions. A business account also lets you shop with the same login.'
      },
      {
        question: 'Is Beezio secure?',
        answer:
          'We use encrypted connections and trusted payment processors. Your data and payments are handled with standard industry safeguards.'
      },
      {
        question: 'How do I contact support?',
        answer:
          'Email support@beezio.co and we will get back to you as quickly as possible.'
      },
      {
        question: 'How do I reset my password?',
        answer:
          'Use the Forgot Password link on the login screen to reset via email.'
      }
    ]
  },
  {
    title: 'For Sellers',
    faqs: [
      {
        question: 'How do I list products?',
        answer:
          'Use the seller dashboard to add products, upload images, and set pricing. You can manage inventory and listings from the same place.'
      },
      {
        question: 'How does pricing work?',
        answer:
          'You set what you want to receive per sale. You also choose whether affiliates can promote each product and what they earn on a qualifying sale.'
      },
      {
        question: 'What fees do I pay?',
        answer:
          'Basic business profiles and storefronts are free. Optional advertising and paid listing plans are separate; see the current pricing and applicable order terms.'
      },
      {
        question: 'Does tax or shipping come out of my payout?',
        answer:
          'Your seller amount is paid on eligible completed sales. Any shipping charge you set is added to your payout. The shopper sees any shipping charge and applicable tax before payment.'
      }
    ]
  },
  {
    title: 'Existing product promotion accounts',
    faqs: [
      {
        question: `What is the ${getPartnerProgramLabel()}?`,
        answer:
          `The ${getPartnerProgramLabel()} lets ${getPartnerLabel().toLowerCase()} use a business account to share eligible products through their storefront or tracked links.`
      },
      {
        question: 'How do I share products?',
        answer:
          'Choose a product in your Business Center or store and open its promotion tools to get tracked links and QR codes.'
      },
      {
        question: `Is the ${getPartnerProgramLabel()} active?`,
        answer:
          'Existing account tools and applicable terms remain available. Check the account and current program eligibility for any qualifying sale.'
      }
    ]
  },
  {
    title: 'Existing referral tools',
    faqs: [
      {
        question: 'What does a Beezio referral partner do?',
        answer:
          'Referral partners use a personal signup link to introduce shoppers, sellers, and affiliates. Eligible transactions involving those referrals can earn rewards under the program terms.'
      },
      {
        question: 'Where is my referral signup link?',
        answer:
          'Open the referral tools in your shopper account or Business Center to copy your link or download your QR code.'
      }
    ]
  },
  {
    title: 'For Buyers',
    faqs: [
      {
        question: 'How do I find products?',
        answer:
          'Use the marketplace search and filters, or browse curated sections on the homepage.'
      },
      {
        question: 'Do I need an account to shop?',
        answer:
          'You can browse products and build a cart without an account. Sign in with your shopper or business account before checkout. If you’re new and only want to shop, create a free shopper account.'
      }
    ]
  },
  {
    title: 'Payments',
    faqs: [
      {
        question: 'How do sellers get paid?',
        answer:
          'Eligible seller, affiliate, and referral payouts are sent through PayPal. Add your payout details in your account.'
      },
      {
        question: 'How long do payouts take?',
        answer:
          'Earnings have a 14-day hold from completed order payment. After the hold, eligible balances of at least $5 are processed on the 15th and last calendar day of each month through PayPal. Early payout cannot bypass the hold. Disputes pause only the affected order’s funds; other eligible earnings release normally.'
      },
      {
        question: 'Is there a monthly fee for a basic business page or storefront?',
        answer:
          'Beezio is free to join. Basic business pages and storefronts have no monthly fee. Optional paid promotion and additional listing capacity are separate.'
      },
      {
        question: 'Are there any signup fees?',
        answer:
          'No. Creating an account is free.'
      }
    ]
  },
  {
    title: 'Technical',
    faqs: [
      {
        question: 'Do you offer an API?',
        answer:
          'Not at the moment. We are focused on the core marketplace experience and will share updates if an API becomes available.'
      },
      {
        question: 'Can I use a custom domain?',
        answer:
          'Yes, sellers can connect a custom domain to their storefront.'
      },
      {
        question: 'Is there a mobile app?',
        answer:
          'Beezio runs as a responsive web app that works well on mobile. A dedicated app is not available yet.'
      }
    ]
  }
];

const FAQPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero Section */}
      <section className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-12 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-3xl sm:text-4xl md:text-6xl font-bold mb-4 sm:mb-6">Frequently Asked Questions</h1>
          <p className="text-base sm:text-xl md:text-2xl opacity-90">
            Answers about local shopping, business pages, stores, advertising and payments
          </p>
        </div>
      </section>

      {/* FAQ Categories */}
      <section className="py-8 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Programs" className="mb-6 flex flex-wrap gap-4 text-sm font-semibold text-blue-800">
            <Link className="underline" to="/sellers">Sellers</Link>
            <Link className="underline" to="/pricing">Business pricing</Link>
            <Link className="underline" to="/site-index">Find your town</Link>
          </nav>
          <div className="mb-10 rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
            <h2 className="text-2xl font-black text-slate-950">Want your storefront to look as polished as MareBelle or RedTail?</h2>
            <p className="mt-2 text-slate-700">Use the beginner-friendly storefront guide for branding, layouts, product placement, custom domains, social media, and the final launch checklist.</p>
            <a href="/faq/storefronts" className="mt-5 inline-flex rounded-full bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800">Open the storefront setup guide</a>
          </div>
          {faqSections.map((category, categoryIndex) => (
            <div key={categoryIndex} className="mb-8 sm:mb-12">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4 sm:mb-6 text-center bg-gradient-to-r from-blue-600 to-indigo-600 text-transparent bg-clip-text">
                {category.title}
              </h2>
              <div className="space-y-4 sm:space-y-6">
                {category.faqs.map((faq, idx) => (
                  <div key={idx} className="bg-white rounded-lg shadow-lg p-4 sm:p-6 hover:shadow-xl transition-shadow">
                    <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2 sm:mb-3">{faq.question}</h3>
                    <p className="text-sm sm:text-base text-gray-700 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="pb-8 sm:pb-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <PayoutTimingNotice />
        </div>
      </section>

      {/* Contact Section */}
      <section className="py-8 sm:py-16 bg-gradient-to-r from-gray-100 to-gray-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-4 sm:mb-6">Still Have Questions?</h2>
          <p className="text-lg sm:text-xl text-gray-600 mb-6 sm:mb-8">
            Our support team is here to help you succeed
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8">
            <div className="bg-white rounded-lg shadow-lg p-4 sm:p-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-2">Email Support</h3>
              <p className="text-sm sm:text-base text-gray-600 mb-4">Get detailed answers to your questions</p>
              <a href="mailto:support@beezio.co" className="text-sm sm:text-base text-blue-600 font-semibold hover:text-blue-700 break-all">
                support@beezio.co
              </a>
            </div>
            <div className="bg-white rounded-lg shadow-lg p-4 sm:p-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-2">Contact Us</h3>
              <p className="text-sm sm:text-base text-gray-600 mb-4">View all contact options</p>
              <a href="/contact" className="text-sm sm:text-base text-blue-600 font-semibold hover:text-blue-700">
                Contact Page
              </a>
            </div>
            <div className="bg-white rounded-lg shadow-lg p-4 sm:p-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-2">How It Works</h3>
              <p className="text-sm sm:text-base text-gray-600 mb-4">Learn about our platform</p>
              <a href="/how-it-works" className="text-sm sm:text-base text-blue-600 font-semibold hover:text-blue-700">
                View Guide
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default FAQPage;
