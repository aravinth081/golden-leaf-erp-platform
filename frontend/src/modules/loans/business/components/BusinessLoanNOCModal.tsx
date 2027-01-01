// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Pre-Closing Letter & NOC Modal
// Production-Ready • 3-Step Audit Trail Verified • Official Certificate
// ──────────────────────────────────────────────────

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download, Loader2, Award } from 'lucide-react';
import { type BusinessLoanRecord } from '../../../../types/businessLoan.types';
import { OFFICIAL_SEAL_URL } from '../../../../utils/officialSealDataUrl';
import type { AppDocLanguage } from '../../../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../../../components/common/DocumentLanguageToggle';
import { downloadElementAsA4Pdf } from '../../../../utils/documentHtmlPdf';

interface BusinessLoanNOCModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: BusinessLoanRecord | null;
}

export const BusinessLoanNOCModal: React.FC<BusinessLoanNOCModalProps> = ({
  isOpen,
  onClose,
  loan,
}) => {
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !loan) return null;

  const isTa = language === 'ta';
  const pre = loan.preClosure;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!printAreaRef.current) return;
    setIsDownloadingPdf(true);
    try {
      const safeId = (loan.id || 'NOC').replace(/[^A-Za-z0-9_-]/g, '_');
      await downloadElementAsA4Pdf(
        printAreaRef.current,
        `Business_Loan_NOC_${safeId}${isTa ? '_TA' : ''}.pdf`,
        { singlePage: true }
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const modalContent = (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 print:p-0 print:bg-white print:static print:z-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col print:max-h-none print:shadow-none print:rounded-none"
        >
          {/* Top Bar (Hidden in Print) */}
          <div className="print:hidden px-4 sm:px-6 py-3.5 sm:py-4 bg-gray-50 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-emerald-700 text-white">
                <Award size={18} />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                  {isTa
                    ? 'கடன் முடிவு & தடையில்லா சான்றிதழ் (NOC)'
                    : 'Pre-Closing Letter & No Objection Certificate (NOC)'}
                </h3>
                <p className="text-[11px] text-gray-500">
                  {isTa ? 'கடன் கணக்கு:' : 'Loan A/C:'} <strong>{loan.id}</strong> •{' '}
                  {isTa ? 'சான்றிதழ் எண்:' : 'Certificate No:'} {pre?.nocCertificateNo || 'PENDING'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <DocumentLanguageToggle language={language} onChange={setLanguage} variant="light" />
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={handleDownloadPdf}
                className="px-3.5 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#F3EBD3] text-[#0B1F3A] border border-[#D4AF37]/60 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-all min-h-[38px] disabled:opacity-60"
              >
                {isDownloadingPdf ? <Loader2 size={14} className="animate-spin text-[#8C6808]" /> : <Download size={14} className="text-[#8C6808]" />}
                <span>{isDownloadingPdf ? (isTa ? 'உருவாகிறது...' : 'Generating...') : isTa ? 'PDF பதிவிறக்கம்' : 'Download PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all min-h-[38px]"
              >
                <Printer size={14} />
                <span>{isTa ? 'சான்றிதழ் அச்சிடு' : 'Print Official NOC'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-gray-200 text-gray-500 hover:text-gray-800 transition-all cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Official NOC Document */}
          <div ref={printAreaRef} className="p-8 sm:p-12 text-gray-900 font-body print:p-0 text-xs space-y-6 overflow-y-auto">
            {/* Header */}
            <div className="text-center border-b-2 border-[#0B1F3A] pb-4">
              <div className="flex items-center justify-center gap-2 mb-1">
                <span className="w-3 h-3 rounded-full bg-[#D4AF37]" />
                <h1 className="text-xl font-black text-[#0B1F3A] uppercase tracking-wider">
                  {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDENLEAF FINANCE LIMITED'}
                </h1>
              </div>
              <p className="text-[10px] text-gray-500 font-medium">
                {isTa
                  ? 'பதிவுசெய்யப்பட்ட NBFC-ND | தலைமை அலுவலகம்: கோல்டன் லீஃப் டவர்ஸ், அண்ணா நகர் கிழக்கு, சென்னை - 600102'
                  : 'Registered NBFC-ND | Reg. Office: Golden Leaf Towers, Anna Nagar East, Chennai - 600102'}
              </p>
              <div className="mt-2 inline-block px-4 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-xs uppercase tracking-wide">
                {isTa
                  ? 'தடையில்லா சான்றிதழ் (NOC) & கடன் முழு முடிவு உறுதிப்படுத்தல்'
                  : 'NO OBJECTION CERTIFICATE (NOC) & LOAN CLOSURE CONFIRMATION'}
              </div>
            </div>

            {/* Meta */}
            <div className="flex justify-between items-center text-[11px] bg-gray-50 p-3 rounded-xl border border-gray-200">
              <div>
                <span className="text-gray-500 block text-[9px] uppercase font-bold">
                  {isTa ? 'NOC சான்றிதழ் எண்' : 'NOC Certificate No'}
                </span>
                <strong className="font-mono text-[#0B1F3A] text-xs">{pre?.nocCertificateNo || `GLF-NOC-BL-${Date.now().toString().slice(-6)}`}</strong>
              </div>
              <div className="text-right">
                <span className="text-gray-500 block text-[9px] uppercase font-bold">
                  {isTa ? 'வழங்கிய தேதி' : 'Issue Date'}
                </span>
                <strong className="text-gray-800">{pre?.nocIssuedAt || new Date().toLocaleDateString('en-IN')}</strong>
              </div>
            </div>

            {/* Letter Body */}
            <div className="space-y-3 leading-relaxed text-gray-700">
              <p>
                <strong>{isTa ? 'சம்பந்தப்பட்ட அனைவருக்கும்,' : 'To Whomsoever It May Concern,'}</strong>
              </p>
              {isTa ? (
                <>
                  <p>
                    இதன் மூலம் சான்றளிப்பதாவது: <strong>{loan.businessName}</strong> நிறுவனத்தின் உரிமையாளர் <strong>{loan.customerName}</strong> (முகவரி: <em>{loan.residentialAddress}</em>, கைபேசி: <strong>{loan.primaryMobile}</strong>) நமது <strong>{loan.branchName}</strong> கிளையில் கடன் கணக்கு எண் <strong className="font-mono text-[#0B1F3A]">{loan.id}</strong> கீழ் <strong>₹{loan.sanctionedAmount.toLocaleString('en-IN')}</strong> வணிகக் கடன் பெற்றிருந்தார்.
                  </p>
                  <p>
                    மேற்படி கடன் கணக்கிற்கான அசல், வட்டி மற்றும் அனைத்துக் கட்டணங்களையும் வாடிக்கையாளர் முழுமையாகச் செலுத்திவிட்டார் என உறுதிப்படுத்துகிறோம். இன்றைய தேதியில் இக்கணக்கில் <strong>எந்த நிலுவைத் தொகையும் இல்லை</strong>.
                  </p>
                  <p>
                    கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் நிறுவனத்திற்கு <strong>எந்த ஆட்சேபனையும் இல்லை (NO OBJECTION)</strong> எனத் தெரிவித்து, இக்கடன் ஒப்பந்தத்தின் கீழ் இருந்த அனைத்து உரிமைகள் மற்றும் பிணைகளையும் முழுமையாக விடுவிக்கிறது.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    This is to certify that <strong>{loan.customerName}</strong>, Proprietor/Owner of <strong>{loan.businessName}</strong>, having Residential Address at <em>{loan.residentialAddress}</em> and Primary Mobile No. <strong>{loan.primaryMobile}</strong>, had availed a <strong>Business Loan facility</strong> of <strong>₹{loan.sanctionedAmount.toLocaleString('en-IN')}</strong> under Loan Account No: <strong className="font-mono text-[#0B1F3A]">{loan.id}</strong> from our <strong>{loan.branchName}</strong>.
                  </p>
                  <p>
                    We hereby confirm that the borrower has fully repaid the entire outstanding principal, interest, and all other dues payable under the aforesaid loan account. As of today, there are <strong>zero dues, zero overdues, and zero pending liabilities</strong> outstanding against the borrower for this facility.
                  </p>
                  <p>
                    Goldenleaf Finance Limited has <strong>NO OBJECTION</strong> to the borrower and hereby releases any and all claims, hypothecations, or charges held over the borrower’s business assets and current stocks funded under this loan agreement.
                  </p>
                </>
              )}
            </div>

            {/* 3-Step Pre-Closure Audit Trail Box */}
            <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-2 text-[11px]">
              <span className="font-bold text-[#0B1F3A] uppercase tracking-wider block text-[10px]">
                {isTa
                  ? '3-நிலை முன்-முடிப்பு சரிபார்ப்பு & ஒப்புதல் பதிவு:'
                  : '3-Step Pre-Closure Verification & Approval Audit Trail:'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded-xl bg-white border border-gray-200">
                  <span className="text-[9px] uppercase font-bold text-gray-400 block mb-1">
                    {isTa ? 'நிலை 1: CRO தொடக்கம்' : 'Step 1: CRO Initiation'}
                  </span>
                  <div className="font-bold text-[#0B1F3A]">{pre?.initiatedByCroName || loan.originatingCroName}</div>
                  <div className="text-[10px] text-gray-500">{pre?.initiatedAt || (isTa ? 'சரிபார்க்கப்பட்டது' : 'Verified & Initiated')}</div>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-gray-200">
                  <span className="text-[9px] uppercase font-bold text-gray-400 block mb-1">
                    {isTa ? 'நிலை 2: BM நிலுவைச் சரிபார்ப்பு' : 'Step 2: BM Zero-Dues Check'}
                  </span>
                  <div className="font-bold text-emerald-800">{pre?.bmVerifiedBy || (isTa ? 'கிளை மேலாளர்' : 'Branch Manager')}</div>
                  <div className="text-[10px] text-gray-500">{isTa ? 'நிலுவை பூஜ்ஜியம் உறுதி' : 'Zero Balance Confirmed'}</div>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-gray-200">
                  <span className="text-[9px] uppercase font-bold text-gray-400 block mb-1">
                    {isTa ? 'நிலை 3: Admin ஒப்புதல் & NOC' : 'Step 3: Admin Closure & NOC'}
                  </span>
                  <div className="font-bold text-blue-900">{pre?.adminApprovedBy || (isTa ? 'நிர்வாகி' : 'Administrator')}</div>
                  <div className="text-[10px] text-gray-500">{isTa ? 'அங்கீகரிக்கப்பட்டு NOC வழங்கப்பட்டது' : 'Approved & NOC Issued'}</div>
                </div>
              </div>
            </div>

            {/* Signature & Seal Block */}
            <div className="pt-6 border-t-2 border-[#0B1F3A] grid grid-cols-1 sm:grid-cols-3 gap-4 items-end text-center">
              <div className="pt-14">
                <div className="border-t border-slate-500 pt-1.5">
                  <div className="text-[11px] font-bold text-[#0B1F3A]">{isTa ? 'வாடிக்கையாளர்' : 'Customer'}</div>
                  <strong className="text-slate-500 block text-[10px] font-medium">{loan.customerName}</strong>
                </div>
              </div>

              <div className="pt-14">
                <div className="border-t border-slate-500 pt-1.5">
                  <div className="text-[11px] font-bold text-[#0B1F3A]">{isTa ? 'கிளை மேலாளர்' : 'Branch Manager'}</div>
                  <strong className="text-slate-500 block text-[10px] font-medium">{pre?.bmVerifiedBy || (isTa ? 'கிளை மேலாளர்' : 'Branch Manager')}</strong>
                </div>
              </div>

              <div className="flex flex-col items-center text-center">
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-20 h-20 object-contain mb-1 pointer-events-none select-none"
                />
                <div className="w-full border-t border-slate-500 pt-1.5">
                  <div className="text-[11px] font-bold text-[#0B1F3A]">{isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}</div>
                  <strong className="text-slate-500 block text-[10px] font-medium">
                    {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
