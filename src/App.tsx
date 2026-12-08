/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Navbar, type ModalType } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { IntegrationsSection } from './components/IntegrationsSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { CallRoutingFlowSection } from './components/CallRoutingFlowSection';
import { WhereItFitsSection } from './components/WhereItFitsSection';
import { BuiltInSection } from './components/BuiltInSection';
import { DevelopersSection } from './components/DevelopersSection';
import { RoiCalculatorSection } from './components/RoiCalculatorSection';
import { PricingSection } from './components/PricingSection';
import { FooterSection } from './components/FooterSection';
import { AuthAndDemoModals } from './components/AuthAndDemoModals';

export default function App() {
  const [activeModal, setActiveModal] = useState<ModalType>(null);

  const handleNavigate = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#141820]">
        <Navbar
          onOpenModal={setActiveModal}
          onNavigate={handleNavigate}
        />

        <main className="flex-1">
          <HeroSection
            onOpenModal={setActiveModal}
            onNavigate={handleNavigate}
          />
          <IntegrationsSection onOpenModal={setActiveModal} />
          <HowItWorksSection />
          <CallRoutingFlowSection />
          <WhereItFitsSection />
          <BuiltInSection />
          <DevelopersSection onOpenModal={setActiveModal} />
          <RoiCalculatorSection onOpenModal={setActiveModal} />
          <PricingSection onOpenModal={setActiveModal} />
        </main>

        <FooterSection
          onOpenModal={setActiveModal}
          onNavigate={handleNavigate}
        />

        <AuthAndDemoModals
          activeModal={activeModal}
          onClose={() => setActiveModal(null)}
          onSwitchModal={(modal) => setActiveModal(modal)}
        />
      </div>
    </MotionConfig>
  );
}
