// Same functions as pdfGenerator, but the PDF libraries download only when one is first called.
import type * as Pdf from './pdfGenerator';

export type {
  PDFReportOptions,
  PDFReportSection,
  PDFBillOptions,
  PDFCollectionSheetOptions,
  PDFDemandSheetOptions,
  PDFDemandSheetClientRow,
  PDFDemandSheetCenterRow,
  PDFAttendanceDayRow,
  PDFAttendanceOptions,
  PDFForm16AOptions,
} from './pdfGenerator';

type Name = {
  [K in keyof typeof Pdf]: (typeof Pdf)[K] extends (...args: never[]) => Promise<unknown> ? K : never;
}[keyof typeof Pdf];

function lazy<K extends Name>(name: K) {
  return (async (...args: unknown[]) => {
    const mod = await import('./pdfGenerator');
    return (mod[name] as (...a: unknown[]) => Promise<unknown>)(...args);
  }) as unknown as (typeof Pdf)[K];
}

export const generateReportPDF = lazy('generateReportPDF');
export const generateReportPDFBlobUrl = lazy('generateReportPDFBlobUrl');
export const generateBillPDF = lazy('generateBillPDF');
export const generateBillPDFBlobUrl = lazy('generateBillPDFBlobUrl');
export const generateCollectionSheetPDF = lazy('generateCollectionSheetPDF');
export const generateCollectionSheetPDFBlobUrl = lazy('generateCollectionSheetPDFBlobUrl');
export const generateDemandSheetPDF = lazy('generateDemandSheetPDF');
export const generateDemandSheetPDFBlobUrl = lazy('generateDemandSheetPDFBlobUrl');
export const generateMonthlyAttendancePDF = lazy('generateMonthlyAttendancePDF');
export const generateMonthlyAttendancePDFBlobUrl = lazy('generateMonthlyAttendancePDFBlobUrl');
export const generateEODSettlementPDF = lazy('generateEODSettlementPDF');
export const generateEODSettlementPDFBlobUrl = lazy('generateEODSettlementPDFBlobUrl');
export const generateConsolidatedEODPDF = lazy('generateConsolidatedEODPDF');
export const generateGoldLoanPawnTicketPDF = lazy('generateGoldLoanPawnTicketPDF');
export const generateGoldLoanPawnTicketPDFBlobUrl = lazy('generateGoldLoanPawnTicketPDFBlobUrl');
export const generateInvestorBondPDF = lazy('generateInvestorBondPDF');
export const generateFDBondPDF = lazy('generateFDBondPDF');
export const generateForm16APDF = lazy('generateForm16APDF');
