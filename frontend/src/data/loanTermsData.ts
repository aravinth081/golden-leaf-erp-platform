// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sanction Letter & Terms and Conditions Data
// Source of Truth: IDFC FIRST Bank / Golden Leaf Finance NBFC Master Agreement
// Features: 28 Legal Clauses (English & தமிழ்) + Schedule of Charges (MID) + IT Act 2000 Declarations
// ──────────────────────────────────────────────────

export interface LegalClause {
  number: number;
  titleEn: string;
  titleTa: string;
  textEn: string;
  textTa: string;
}

export interface ScheduleItem {
  id: string;
  labelEn: string;
  labelTa: string;
  valueEn: string;
  valueTa: string;
  category: 'applicant' | 'financial' | 'charges' | 'delinquency' | 'officer';
}

export interface DefaultSanctionTemplate {
  companyNameEn: string;
  companyNameTa: string;
  companyRegEn: string;
  companyRegTa: string;
  registeredOfficeEn: string;
  registeredOfficeTa: string;
  contactEmail: string;
  customerCareNo: string;
  sampleApplicantEn: {
    applicantName: string;
    coApplicant1Name: string;
    coApplicant2Name: string;
    loanAccountNo: string;
    applicationDate: string;
    place: string;
    fixedRoi: number;
    loanAmount: number;
    tenureMonths: number;
    noOfEmis: number;
    tentativeEmi: number;
    loanPurpose: string;
    docCharges: number;
    gstCharges: number;
    lifeInsurance: number;
    generalInsurance: number;
    stampDuty: number;
    totalDeductions: number;
    foreclosureAmount: number;
    netDisbursement: number;
    repaymentMode: string;
    repaymentFrequency: string;
    emiDueDate: number;
    penalCharges: string;
    bounceCharges: string;
    swapCharges: string;
    foreclosureCharges: string;
    lockInDays: number;
    partPaymentCharges: string;
    authorisedOfficer: string;
    authorisedOfficerEmpId: string;
  };
  sampleApplicantTa: {
    applicantName: string;
    coApplicant1Name: string;
    coApplicant2Name: string;
    loanAccountNo: string;
    applicationDate: string;
    place: string;
    fixedRoi: number;
    loanAmount: number;
    tenureMonths: number;
    noOfEmis: number;
    tentativeEmi: number;
    loanPurpose: string;
    docCharges: number;
    gstCharges: number;
    lifeInsurance: number;
    generalInsurance: number;
    stampDuty: number;
    totalDeductions: number;
    foreclosureAmount: number;
    netDisbursement: number;
    repaymentMode: string;
    repaymentFrequency: string;
    emiDueDate: number;
    penalCharges: string;
    bounceCharges: string;
    swapCharges: string;
    foreclosureCharges: string;
    lockInDays: number;
    partPaymentCharges: string;
    authorisedOfficer: string;
    authorisedOfficerEmpId: string;
  };
}

export const SANCTION_TEMPLATE_METADATA: DefaultSanctionTemplate = {
  companyNameEn: 'Golden Leaf Finance Limited',
  companyNameTa: 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்',
  companyRegEn: 'RBI Registered NBFC-ND | CIN: U65923TN2020PLC138942',
  companyRegTa: 'ரிசர்வ் வங்கி பதிவுபெற்ற வங்கி சாரா நிதி நிறுவனம் | CIN: U65923TN2020PLC138942',
  registeredOfficeEn: 'Golden Leaf Towers, No. 42, 2nd Avenue, Anna Nagar East, Chennai - 600102, Tamil Nadu, India',
  registeredOfficeTa: 'கோல்டன் லீஃப் டவர்ஸ், எண். 42, 2-வது அவென்யூ, அண்ணா நகர் கிழக்கு, சென்னை - 600102, தமிழ்நாடு, இந்தியா',
  contactEmail: 'sampark@goldenleaffinance.com',
  customerCareNo: '1800 10 888',

  sampleApplicantEn: {
    applicantName: 'Applicant Name',
    coApplicant1Name: '—',
    coApplicant2Name: 'None',
    loanAccountNo: '—',
    applicationDate: '—',
    place: 'Main Branch',
    fixedRoi: 24.5,
    loanAmount: 100000,
    tenureMonths: 24,
    noOfEmis: 24,
    tentativeEmi: 5312,
    loanPurpose: 'RETAIL TRADE / VYAPAAR VRIDDHI',
    docCharges: 2000,
    gstCharges: 360,
    lifeInsurance: 2583,
    generalInsurance: 300,
    stampDuty: 0,
    totalDeductions: 5243,
    foreclosureAmount: 0,
    netDisbursement: 94757,
    repaymentMode: 'NACH (National Automated Clearing House)',
    repaymentFrequency: 'Monthly',
    emiDueDate: 3,
    penalCharges: '2% per month of the unpaid EMI or Rs. 300 whichever is higher',
    bounceCharges: '7.5% of the EMI outstanding + GST (minimum Rs. 400 + GST; maximum Rs. 1000 + GST)',
    swapCharges: 'INR 500/- + GST as applicable',
    foreclosureCharges: '4% of the principal outstanding amount + GST for standard accounts. For Micro & Small tagged applications – Nil charge',
    lockInDays: 180,
    partPaymentCharges: '4% of Principal Loan Outstanding + GST as applicable',
    authorisedOfficer: 'Authorized Admin',
    authorisedOfficerEmpId: '—',
  },

  sampleApplicantTa: {
    applicantName: 'விண்ணப்பதாரர் பெயர்',
    coApplicant1Name: 'இல்லை',
    coApplicant2Name: 'இல்லை',
    loanAccountNo: '—',
    applicationDate: '—',
    place: 'முதன்மை கிளை',
    fixedRoi: 26.5,
    loanAmount: 100000,
    tenureMonths: 24,
    noOfEmis: 24,
    tentativeEmi: 5312,
    loanPurpose: 'சில்லறை வர்த்தகம் / வியாபார் விருத்தி (RETAIL TRADE)',
    docCharges: 2000,
    gstCharges: 360,
    lifeInsurance: 2583,
    generalInsurance: 300,
    stampDuty: 0,
    totalDeductions: 5243,
    foreclosureAmount: 0,
    netDisbursement: 94757,
    repaymentMode: 'NACH (தேசிய தானியங்கி தீர்வு இல்லம்)',
    repaymentFrequency: 'மாதாந்திரம் (Monthly)',
    emiDueDate: 3,
    penalCharges: 'செலுத்தப்படாத EMI-ல் மாதத்திற்கு 2% அல்லது ரூ. 300, இதில் எது அதிகமோ அது',
    bounceCharges: 'நிலுவையில் உள்ள தவணை தொகையில் 7.5% + GST (குறைந்தபட்சம் ரூ. 400 + GST; அதிகபட்சம் ரூ. 1000 + GST)',
    swapCharges: 'ரூ. 500/- + பொருந்தக்கூடிய GST',
    foreclosureCharges: 'அசல் நிலுவைத் தொகையில் 4% + GST. குறு மற்றும் சிறு தொழில்களுக்கான விண்ணப்பங்களுக்கு - கட்டணம் இல்லை',
    lockInDays: 180,
    partPaymentCharges: 'அசல் நிலுவைத் தொகையில் 4% + பொருந்தக்கூடிய GST',
    authorisedOfficer: 'அங்கீகரிக்கப்பட்ட நிர்வாகி',
    authorisedOfficerEmpId: '—',
  },
};

export const ELECTRONIC_RECORD_DECLARATIONS = {
  en: [
    {
      clauseNo: 1,
      text: 'I/We are aware that this document/Application is an electronic record in terms of Information Technology Act, 2000 and rules there under as applicable to electronic records in various statutes as amended by the Information Technology Act, 2000. This electronic record is generated by a computer system and does not require any physical signatures.',
    },
    {
      clauseNo: 2,
      text: 'Electronic communications shall be deemed to have been received by me/us, when the said electronic communication is sent to the email address / mobile number / details provided by me/us or any other third party. I/We shall not hold Golden Leaf Finance or its business partners/service providers/authorized third parties responsible for any such communications received, nor will any such communication amount to spam, unsolicited communication or a violation of registration on the national do not call registry.',
    },
    {
      clauseNo: 3,
      text: 'I/We hereby expressly acknowledge and confirm that I/We have read, verified, understood, irrevocably agreed to and accepted and delivered all the contents/terms and conditions contained in the Application Form, Key Fact Statement (collectively, "Loan Documents") online by ticking/clicking/checking the "I Agree" or "I Agree and Accept" or any similar icon/tab/option on the online system/Website/portal/platform as well as by entering the one-time password ("OTP") provided to my/our mobile number registered with the Company, and that there is no requirement of any other physical signature on the Loan Documents.',
    },
    {
      clauseNo: 4,
      text: 'I/We undertake and declare that if there are any changes in the particulars and information given by me/us while availing the Loan facility, I/We shall within 30 days from the date of any such change in the particulars and information disclose the details of such changes to Golden Leaf Finance without withholding the same.',
    },
  ],
  ta: [
    {
      clauseNo: 1,
      text: 'தகவல் தொழில்நுட்பச் சட்டம், 2000 மற்றும் தகவல் தொழில்நுட்பச் சட்டம் 2000 ஆல் திருத்தப்பட்ட பல்வேறு சட்டங்களில் உள்ள மின்னணு பதிவுகளுக்கு பொருந்தக்கூடிய விதிகள் ஆகியவற்றின் கீழ் இந்த ஆவணம்/விண்ணப்பம் ஒரு மின்னணு பதிவாகும் என்பதை நான்/நாங்கள் அறிவோம். இந்த மின்னணு பதிவு கணினி அமைப்பால் உருவாக்கப்பட்டது மற்றும் எந்த நேரடி உடல் கையொப்பங்களும் இதற்குத் தேவையில்லை.',
    },
    {
      clauseNo: 2,
      text: 'நான்/நாங்கள் அல்லது வேறு ஏதேனும் மூன்றாம் தரப்பினரால் வழங்கப்பட்ட மின்னஞ்சல் முகவரி / மொபைல் எண் / விவரங்களுக்கு மேற்படி மின்னணு தகவல் தொடர்பு அனுப்பப்படும் போது, மின்னணு தகவல் தொடர்புகள் என்னால்/எங்களால் பெறப்பட்டதாகக் கருதப்படும். கோல்டன் லீஃப் பைனான்ஸ் அல்லது அதன் வணிக பங்காளிகள்/சேவை வழங்குநர்கள்/அங்கீகரிக்கப்பட்ட மூன்றாம் தரப்பினரிடமிருந்து பெறப்படும் தகவல்களுக்கு அவர்களை பொறுப்பாக்க மாட்டோம்; இத்தகைய தொடர்புகள் தேசிய டூ-நாட்-கால் பதிவின் புறக்கணிப்பாகவோ அல்லது தேவையற்ற விளம்பரமாகவோ கருதப்படாது.',
    },
    {
      clauseNo: 3,
      text: '“நான் ஏற்றுக்கொள்கிறேன்” அல்லது “சம்மதிக்கிறேன்” அல்லது ஆன்லைன் போர்ட்டல்/பிளாட்ஃபாரத்தில் காணப்படும் அதே போன்ற ஐகான்/டேப் தேர்வில் டிக்/கிளிக் செய்வதன் மூலம் கடன் ஆவணங்கள் அனைத்தையும் நான்/நாங்கள் படித்தோம், சரிபார்த்தோம், மாற்றாமல் ஏற்றுக்கொண்டோம் என்பதை வெளிப்படையாக உறுதிப்படுத்துகிறோம். மேலும் பதிவு செய்த மொபைல் எண்ணில் அனுப்பப்படும் ஒருமுறை கடவுச்சொல்லை (OTP) பதிவு செய்வதன் மூலம் இது உறுதிப்படுத்தப்படுகிறது. கடன் ஆவணங்களில் நேரடி கையொப்பத்திற்கு அவசியம் இல்லை என்பதையும், நிறுவனம் இதனை ஏற்றுக் கொண்டதும் நடைமுறைக்கு வரும் என்பதையும் முழுமையாக ஒப்புக்கொள்கிறோம்.',
    },
    {
      clauseNo: 4,
      text: 'கடன் வசதியைப் பெறும்போது என்னால்/எங்களால் வழங்கப்பட்ட விவரங்கள் மற்றும் தகவல்களில் ஏதேனும் மாற்றங்கள் ஏற்பட்டால், அவற்றை மறைத்து வைக்காமல், அத்தகைய மாற்றம் ஏற்பட்ட நாளிலிருந்து 30 நாட்களுக்குள் அத்தகைய மாற்றங்களின் விவரங்களை நிறுவனத்திற்கு எழுத்துப்பூர்வமாக வெளிப்படுத்துவோம் என்று நான்/நாங்கள் உறுதியளிக்கிறோம்.',
    },
  ],
};

export const DELINQUENT_HANDLING_CHARGES = {
  en: [
    { rule: 1, fee: 'INR 750 (Excluding GST)', description: 'Where a notice has been delivered at the communication address and a paper publication is not required.' },
    { rule: 2, fee: 'INR 1,700 (Excluding GST)', description: 'Where no notice has been delivered at the communication address and the paper publication is to be done.' },
    { rule: 3, fee: 'INR 300 (Excluding GST)', description: 'Charge for sending auction notice over and above the preceding points 1 and 2.' },
    { rule: 4, fee: 'INR 200 (Excluding GST)', description: 'For sending Loan Recall notice over and above the preceding points 1 and 2.' },
  ],
  ta: [
    { rule: 1, fee: 'ரூ. 750 (GST தவிர்த்து)', description: 'தொடர்பு முகவரியில் அறிவிப்பு வழங்கப்பட்டு, செய்தித்தாள் வெளியீடு தேவையில்லை என்ற நிலையில்.' },
    { rule: 2, fee: 'ரூ. 1,700 (GST தவிர்த்து)', description: 'தொடர்பு முகவரியில் அறிவிப்பு வழங்கப்படாமல், செய்தித்தாள் பொது அறிவிப்பு வெளியிடப்பட வேண்டிய நிலையில்.' },
    { rule: 3, fee: 'ரூ. 300 (GST தவிர்த்து)', description: 'மேற்கண்ட விதிகள் 1 மற்றும் 2-க்கு கூடுதலாக பொது ஏல அறிவிப்பை அனுப்புவதற்கான கட்டணம்.' },
    { rule: 4, fee: 'ரூ. 200 (GST தவிர்த்து)', description: 'மேற்கண்ட விதிகள் 1 மற்றும் 2-க்கு கூடுதலாக கடன் திரும்பப் பெறுதல் (Loan Recall) அறிவிப்பு அனுப்புவதற்கான கட்டணம்.' },
  ],
};

export const LOAN_TERMS_28_CLAUSES: LegalClause[] = [
  {
    number: 1,
    titleEn: 'Loan Sanction, Purpose & End-Use',
    titleTa: 'கடன் அனுமதி மற்றும் பயன்பாட்டு நோக்கம்',
    textEn: `Pursuant to the Borrower's Loan Application, Golden Leaf Finance Limited ("Company") sanctions the Loan facility not exceeding the amount stated in the Schedule / Sanction Letter. The Borrower shall utilize the Loan strictly for the approved business, personal, or income-generating purpose and never for speculative, capital market, or unlawful activities.`,
    textTa: `கடன் விண்ணப்பத்தின் அடிப்படையில், அட்டவணை / அனுமதி கடிதத்தில் குறிப்பிடப்பட்டுள்ள தொகைக்கு மிகாமல் கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் ("நிறுவனம்") கடனை அனுமதிக்கிறது. அனுமதிக்கப்பட்ட வணிகம் அல்லது தனிப்பட்ட நோக்கத்திற்காக மட்டுமே கடன் பயன்படுத்தப்பட வேண்டும்; ஊக வணிகத்திற்கோ சட்டவிரோத செயல்களுக்கோ பயன்படுத்தக் கூடாது.`,
  },
  {
    number: 2,
    titleEn: 'Disbursement & 15-Day Cooling-Off Cancellation',
    titleTa: 'கடன் விநியோகம் மற்றும் 15 நாள் ரத்து உரிமை',
    textEn: `Disbursement shall be credited via NEFT/RTGS/IMPS or bank instrument after applicable statutory deductions and voluntary insurance premiums opted by the Borrower. The Borrower may cancel the Loan within 15 days of disbursement by refunding the full principal along with accrued proportionate interest and processing charges.`,
    textTa: `சட்டப்பூர்வ பிடித்தங்கள் மற்றும் வாடிக்கையாளர் விருப்பத்துடன் தேர்வு செய்த காப்பீட்டுத் தொகை கழிக்கப்பட்டு, NEFT/RTGS/IMPS மூலம் கடன் வழங்கப்படும். கடன் பெற்ற 15 நாட்களுக்குள் முழு அசல், வட்டி மற்றும் செயலாக்கக் கட்டணத்தைத் திருப்பிச் செலுத்தி கடனை ரத்து செய்யலாம்.`,
  },
  {
    number: 3,
    titleEn: 'Repayment Schedule & Interest Obligation',
    titleTa: 'திருப்பிச் செலுத்தும் அட்டவணை மற்றும் வட்டிப் பொறுப்பு',
    textEn: `The Borrower shall repay the Principal and Interest regularly on or before every scheduled due date (Daily / Weekly / 15-Day / Monthly EMI) without prior demand, time being of the essence of this contract. Interest is computed on the sanctioned schedule basis as disclosed in the Key Fact Statement (KFS).`,
    textTa: `அட்டவணையில் குறிப்பிடப்பட்டுள்ள தவணை தேதிகளில் (தினசரி / வாராந்திர / 15 நாட்கள் / மாதாந்திர EMI) எவ்வித முன்னறிவிப்புமின்றி அசல் மற்றும் வட்டியை உரிய நேரத்தில் திருப்பிச் செலுத்த வேண்டும். KFS-ல் குறிப்பிட்டபடி வட்டி கணக்கிடப்படும்.`,
  },
  {
    number: 4,
    titleEn: 'Fees, Taxes & Statutory Levies',
    titleTa: 'கட்டணங்கள், வரிகள் மற்றும் சட்டப்பூர்வ செலவுகள்',
    textEn: `Applicable documentation charges, stamp duty, GST, and statutory levies disclosed in the Schedule of Charges shall be borne by the Borrower. No hidden charges beyond the Key Fact Statement / Sanction Letter shall be levied during the tenure of the Loan.`,
    textTa: `கட்டண அட்டவணையில் குறிப்பிடப்பட்டுள்ள ஆவணக் கட்டணம், முத்திரைத்தாள் கட்டணம், GST மற்றும் சட்டப்பூர்வ வரிகளை கடன் பெறுபவர் ஏற்க வேண்டும். அனுமதி கடிதத்தில் குறிப்பிடப்படாத மறைமுகக் கட்டணங்கள் எதுவும் வசூலிக்கப்படாது.`,
  },
  {
    number: 5,
    titleEn: 'Overdue Penal Charges & Payment Mandate Rules',
    titleTa: 'தாமதக் கட்டணங்கள் மற்றும் NACH/வங்கி தவணை விதிகள்',
    textEn: `Delay in EMI/installment payment attracts transparent non-compounding penal charges strictly on the overdue installment amount as stated in the Schedule, in compliance with RBI Fair Practices directives. Where NACH / e-Mandate / cheque repayment is opted, the Borrower shall maintain sufficient bank balance on each due date.`,
    textTa: `தவணை செலுத்துவதில் தாமதம் ஏற்பட்டால், நிலுவையில் உள்ள தவணைத் தொகைக்கு மட்டுமே கூட்டு வட்டி இல்லாத தாமதக் கட்டணம் ரிசர்வ் வங்கி விதிகளின்படி விதிக்கப்படும். NACH / காசோலை மூலம் செலுத்துவோர் உரிய தேதியில் வங்கிக் கணக்கில் போதிய இருப்பு வைக்க வேண்டும்.`,
  },
  {
    number: 6,
    titleEn: 'Prepayment, Part-Payment & Foreclosure',
    titleTa: 'முன்கூட்டியே கடன் அடைத்தல் மற்றும் பகுதித் தொகை செலுத்துதல்',
    textEn: `The Borrower may foreclose or make part-payments on the Loan subject to the applicable lock-in period and charges specified in the Schedule (nil foreclosure charge for eligible micro/small loans as per RBI rules). Upon full repayment of dues, the Company shall issue a formal No Objection / Loan Closure Certificate.`,
    textTa: `அட்டவணையில் உள்ள விதிகளின்படி கடன் பெறுபவர் பகுதித் தொகை செலுத்தலாம் அல்லது முழு கடனையும் முன்கூட்டியே அடைக்கலாம் (ரிசர்வ் வங்கி விதிப்படி தகுதியான நுண் கடன்களுக்கு முன்கூட்டிய அடைப்புக் கட்டணம் இல்லை). முழு கடன் அடைத்த பின் தடையில்லாச் சான்றிதழ் (NOC) வழங்கப்படும்.`,
  },
  {
    number: 7,
    titleEn: 'Security, Group Liability & Voluntary Insurance',
    titleTa: 'பிணையம், கூட்டுப் பொறுப்பு மற்றும் விருப்பக் காப்பீடு',
    textEn: `All pledged gold ornaments, hypothecated business assets, or Joint Liability Group (JLG) / Co-Borrower guarantees shall remain continuing security until full settlement of all dues. Credit Life and Asset Insurance are strictly optional and provided only upon explicit consent of the Borrower.`,
    textTa: `அடகு வைக்கப்பட்ட தங்க நகைகள், பிணைய சொத்துக்கள் அல்லது கூட்டுப் பொறுப்பு குழு (JLG) / இணை விண்ணப்பதாரர் உத்தரவாதம் கடன் முழுமையாக அடைக்கப்படும் வரை தொடர் பிணையமாக இருக்கும். கடன் காப்பீடு முற்றிலும் விருப்பத் தேர்வாகும்.`,
  },
  {
    number: 8,
    titleEn: 'Truthful KYC & Borrower Covenants',
    titleTa: 'உண்மையான KYC மற்றும் கடன் பெறுபவரின் கடமைகள்',
    textEn: `The Borrower confirms that all KYC (Aadhaar, PAN), income, and business disclosures are genuine and agrees to notify the Company within 30 days of any change in residential address, contact number, or business ownership. Borrower and Co-Borrower(s) are jointly and severally liable for full repayment.`,
    textTa: `சமர்ப்பிக்கப்பட்ட KYC (ஆதார், பான்), வருமானம் மற்றும் தொழில் விவரங்கள் அனைத்தும் உண்மையானவை என்பதை உறுதிப்படுத்துகிறோம். முகவரி, தொலைபேசி எண் அல்லது உரிமையில் மாற்றம் ஏற்பட்டால் 30 நாட்களுக்குள் நிறுவனத்திற்கு தெரிவிக்க வேண்டும். கடன் பெறுபவரும் இணை விண்ணப்பதாரரும் கூட்டாகவும் தனித்தனியாகவும் பொறுப்பாவார்கள்.`,
  },
  {
    number: 9,
    titleEn: 'Event of Default, CIBIL Reporting & Fair Recovery',
    titleTa: 'தவறுதல் நிகழ்வுகள், சிபில் பதிவு மற்றும் நியாயமான வசூல்',
    textEn: `Continuous non-payment of installments, material misrepresentation, or unauthorized disposal of pledged/hypothecated assets constitutes an Event of Default entitling the Company to recall the Loan, report repayment status to Credit Information Companies (CIBIL/Equifax/CRIF/Experian), and initiate lawful recovery strictly adhering to RBI Fair Practices norms.`,
    textTa: `தொடர்ந்து தவணை தவறுதல், போலி ஆவணம் வழங்குதல் அல்லது பிணைய சொத்தை அனுமதியின்றி மாற்றுதல் ஆகியவை கடன் தவறுதலாகக் கருதப்படும். இத்தகைய சூழலில் கடன் திரும்பப் பெறுதல், CIBIL போன்ற கிரெடிட் பீரோக்களுக்கு தகவல் தெரிவித்தல் மற்றும் ரிசர்வ் வங்கி நியாயமான வசூல் விதிகளின்படி சட்ட நடவடிக்கை எடுக்க நிறுவனத்திற்கு உரிமை உண்டு.`,
  },
  {
    number: 10,
    titleEn: 'Customer Grievance Redressal & Jurisdiction',
    titleTa: 'வாடிக்கையாளர் குறைதீர்ப்பு மற்றும் சட்ட அதிகார வரம்பு',
    textEn: `For any support or complaints, the Borrower may contact Golden Leaf Finance Customer Care (1800 10 888 / sampark@goldenleaffinance.com) or the Nodal Grievance Officer. If unresolved within 30 days, the Borrower may escalate to the RBI Integrated Ombudsman. This Agreement is governed by Indian law with exclusive court jurisdiction in Tamil Nadu.`,
    textTa: `எந்தவொரு புகார் அல்லது உதவிக்கும் வாடிக்கையாளர் சேவை மையத்தை (1800 10 888 / sampark@goldenleaffinance.com) அல்லது குறைதீர்ப்பு அலுவலரை அணுகலாம். 30 நாட்களுக்குள் தீர்வு கிடைக்காவிட்டால் ரிசர்வ் வங்கி குறைதீர்ப்பாளரிடம் முறையிடலாம். இந்த ஒப்பந்தம் இந்திய சட்டங்களுக்கும் தமிழ்நாடு நீதிமன்றங்களின் அதிகார வரம்பிற்கும் உட்பட்டது.`,
  },
];
