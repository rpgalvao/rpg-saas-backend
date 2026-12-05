import { Router } from "express";
import * as QuoteController from "../controllers/quote.controller";

const route = Router();

route.post('/quotes', QuoteController.createQuote);
route.get('/quotes', QuoteController.listQuotes);
route.get('/deals/:dealId/quotes', QuoteController.getQuotesByDeal);
route.get('/quotes/:id/pdf', QuoteController.getQuotePdf);
route.patch('/quotes/:id', QuoteController.updateQuote);
route.patch('/quotes/:id/status', QuoteController.updateQuoteStatus);
route.post('/quotes/:id/convert-to-os', QuoteController.convertQuoteToServiceOrder);
route.delete('/quotes/:id', QuoteController.deleteQuote);
route.post('/quotes/:id/items', QuoteController.addQuoteItem);
route.patch('/quotes/:quoteId/items/:itemId', QuoteController.updateQuoteItem);
route.delete('/quotes/:quoteId/items/:itemId', QuoteController.deleteQuoteItem);

export default route;
