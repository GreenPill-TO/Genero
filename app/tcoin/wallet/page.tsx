"use client";
import React, { type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LandingHeader } from "@tcoin/wallet/components/landing-header";

import { useAuth } from "@shared/api/hooks/useAuth";
import { useModal } from "@shared/contexts/ModalContext";
import SignInModal from "@tcoin/wallet/components/modals/SignInModal";
import { Footer } from "@tcoin/wallet/components/footer";
import { triggerIndexerTouch } from "@shared/lib/indexer/trigger";

export default function HomePage() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { openModal, closeModal } = useModal();

  const handleOpenWallet = (
    e: MouseEvent<HTMLAnchorElement>
  ) => {
    e.preventDefault();
    if (isAuthenticated) {
      void triggerIndexerTouch().catch(() => undefined);
      router.push("/dashboard");
    }
    else
      openModal({
        content: (
          <SignInModal closeModal={closeModal} extraObject={{ isSignIn: true }} />
        ),
        elSize: "4xl",
      });
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground text-base dark:bg-gradient-to-b dark:from-[#000000] dark:via-[#161616] dark:to-[#000000] dark:text-gray-200">
      <LandingHeader />
      <main className="flex-grow bg-background dark:bg-transparent">

        {!isAuthenticated && (
          <section className="pt-32 px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5 md:hidden [@media(min-width:768px)_and_(max-width:1023px)_and_(orientation:landscape)]:block">
            <div className="space-y-2 text-center">
              <p>Local Currency.</p>
              <p>Value = $3.35.</p>
              <p>Proceeds to charity.</p>
              <Link
                href="/dashboard"
                onClick={handleOpenWallet}
                className="inline-block px-4 py-2 bg-[#05656F] text-white dark:bg-gradient-to-r dark:from-[#f8f8f8] dark:via-[#e9e9e9] dark:to-[#cfcfcf] dark:text-black dark:border dark:border-gray-400 no-underline mt-2"
              >
                &lt;open my wallet&gt;
              </Link>
            </div>
          </section>
        )}

        <section
          id="future"
          className="pt-40 px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5 bg-background dark:bg-transparent [@media(max-width:767px)]:pt-12 [@media(min-width:768px)_and_(max-width:1023px)_and_(orientation:landscape)]:pt-12"
        >
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">The future of money is local</h2>
          <p className="mb-2">
            <span className="bg-gray-200 dark:bg-gray-700 px-1">
              Toronto Coin (TCOIN) is a new kind of currency - one rooted in the
              rhythms of city life.
            </span>{" "}
            Designed to keep money circulating in Toronto, every TCOIN
            transaction supports your neighbourhood, your favourite local spot,
            and the causes you care about.
          </p>
          <p>It’s not just money. It’s a movement.</p>
        </section>

        <section id="why" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">Why TCOIN?</h2>
          <div className="space-y-4">
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Built for Toronto.</span> TCOIN is pegged to the price of a TTC fare, so it holds its value in the way that matters most: getting around the city.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Support your community.</span> 3% of each transaction goes to a local nonprofit of your choice. No middlemen. No billion-dollar processors.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Spend or share.</span> Use TCOIN to pay in stores, tip your server, or give directly to someone in need - QR codes make it effortless.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Circulation over accumulation.</span> A small monthly demurrage fee (1%) encourages money to keep moving, not sit idle.
            </p>
          </div>
        </section>

        <section id="how" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">How It Works</h2>
          <p className="mb-2">
            TCOIN combines the best of digital and physical payment systems:
          </p>
          <div className="space-y-4">
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Digital Wallets.</span> A user-friendly app for sending and receiving TCOINs - secure, transparent, and designed to feel familiar.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Physical tBills.</span> We are working on durable polymer notes with embedded RFID chips. Use them just like cash, with added smart features like balance checks and expiry reminders. Contact us if you want to help with this project.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Charity by default.</span> Every time you spend TCOINs, 3% is minted for a local cause. Choose your charity once in the app - it happens automatically.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">QR Codes Everywhere.</span> Panhandlers, artists, merchants, waitstaff - anyone can receive TCOINs with a simple QR. And stores can post a fixed amount for instant payment.
            </p>
          </div>
        </section>

        <section id="real-life" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">A Currency Designed for Real Life</h2>
          <p className="mb-2">TCOIN is engineered for Toronto’s unique needs:</p>
          <div className="space-y-4">
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Stable and sensible.</span> By tying the coin’s value to TTC fares, it remains relevant and stable - even as the Canadian dollar fluctuates.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Transparent and fair.</span> You already pay 3% in credit card fees. With TCOIN that fee is lower, and it becomes a donation to your city instead.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Local by design.</span> Our goal is to keep money moving locally - supporting shops, schools, and social services.
            </p>
          </div>
        </section>

        <section id="infrastructure" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">Not Just Money - Infrastructure</h2>
          <p className="mb-2">
            Money is a public good. With TCOIN, we’re building infrastructure for a fairer economy:
          </p>
          <div className="space-y-4">
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">A system that serves all.</span> From digital wallets to tBills, every part of the TCOIN ecosystem is designed to be inclusive - no bank account required.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Price stability, done right.</span> No artificial scarcity. TCOINs are minted on demand, with supply managed to meet community needs - not speculative interests.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Participatory governance.</span> Toronto DAO oversees the treasury, sets rules, and adapts to community feedback. Decisions are made transparently and with purpose.
            </p>
          </div>
        </section>

        <section id="who" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">Who’s Behind This?</h2>
          <p className="mb-2">
            Toronto Coin is a joint project by <Link href="https://www.tdao.to/">Toronto DAO</Link> and <Link href="https://greenpill.to/">GreenPill Toronto</Link>. Inspired by the Wörgl Experiment, Silvio Gesell, and the Chiemgauer model, we’re creating a real-world currency backed by open-source code, local values, and practical economics.
          </p>
          <p>We believe money should work for people—not the other way around. Like CAD is backed by the Government of Canada and managed by the Bank of Canada, TCOIN is backed by commitments from participating merchants and governed by stewards who are appointed by the charities in the system.</p>
        </section>

        <section id="involved" className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">How to Get Involved</h2>
          <div className="space-y-4">
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Sign up.</span> <Link href="/contact">Join the mailing list</Link> and get early access to buy TCOINs.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Help build it.</span> We’re a grassroots team. <Link href="https://t.me/+EPRHfB_R2kkzZDlh">Message us on Telegram</Link>.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Spread the word.</span> The greatest help we could get is signing up new stores and service providers willing to accept TCOIN.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Explore the details.</span>{" "}
              <Link href="https://docs.google.com/document/d/1eHSfW12Cw7HGznSpMBFJf7TGMOx6uFSatYO2t-ezYtU/edit?tab=t.6am3ekffscmi#heading=h.9j36dhj3y2db">Read the whitepaper</Link>, <Link href="https://drive.google.com/file/d/103zZDnQPfKmaLjxnSBB0B-K7vsCYoazw/view">check out the presentation</Link>, and <Link href="https://github.com/GreenPill-TO/TorontoCoin">see the source code</Link>.
            </p>
            <p>
              <span className="bg-gray-200 dark:bg-gray-700 px-1">Try it out.</span> (Coming soon) Buy TCOINs and support a stronger, more resilient Toronto.
            </p>
          </div>
        </section>

        <section className="px-6 max-w-screen-xl mx-auto [@media(max-width:767px)_and_(orientation:landscape)]:w-[70%] md:w-[70%] lg:w-3/5">
          <h2 className="font-extrabold text-center mt-9 mb-6 text-foreground dark:text-white">What Are You Waiting For?</h2>
          <p className="mb-2">
            <span className="bg-gray-200 dark:bg-gray-700 px-1">TCOIN is a statement, a system, and a tool.</span>
          </p>
          <p>It’s what happens when we reimagine money as a way to build up - not extract from - our communities.</p>
          <p className="mt-4">
            Toronto doesn’t just deserve a better currency.
            <br />
            We’re building one.
          </p>
          <div className="text-center my-6">
            <Link
              href="/dashboard"
              onClick={handleOpenWallet}
              className="inline-block px-4 py-2 bg-[#05656F] text-white dark:bg-gradient-to-r dark:from-[#f8f8f8] dark:via-[#e9e9e9] dark:to-[#cfcfcf] dark:text-black dark:border dark:border-gray-400 no-underline"
            >
              &lt;open my wallet&gt;
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
