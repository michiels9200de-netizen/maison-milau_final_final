// Re-export for .jsx consumers
export {
  ReceiptLabelTemplate,
  resolveReceiptData,
  resolveShippingLabelData,
  generateReceiptHtml,
  generateCoffeeBagLabelHtml,
  generateMultipleCoffeeBagLabelsHtml,
  generateShippingLabelHtml,
  normalizeLabelFormat,
  printReceiptViaIframe,
} from './ReceiptLabelTemplate.tsx';
