import React from 'react';
import { EODSettlementPanel } from './EODSettlementPanel';

export const EODPage: React.FC = () => {
  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto pb-20">
      <EODSettlementPanel />
    </div>
  );
};

export default EODPage;
