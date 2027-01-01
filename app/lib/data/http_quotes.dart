// The quote page's doors over HTTP, apart from the rest of the client (engine/http_engine_api.dart mixes this in and sends the requests).
import '../engine/engine_api.dart';
import '../core/ui/photo_kinds.dart' show DeliveryPhotoApi;
import 'after_yes.dart';
import 'job_photos.dart' show JobPhotoApi;
import 'fault_report.dart' show FaultsApi;
import 'findings.dart' show FindingsApi;
import 'jobs_now.dart';
import 'material.dart';
import 'quote_draft.dart';
import 'quote_made.dart';
import 'quote_path.dart';
import 'quote_photos.dart';
import 'quote_said.dart';
import 'sign_off.dart' show SignOffApi;
import 'snag.dart' show SnagLocalApi;
import 'stock_line.dart' show StockLineApi;

mixin HttpQuotes implements QuoteDraftApi, QuoteReopenApi, QuoteSaidApi, QuotePhotosApi, AfterYesApi, MaterialApi, FindingsApi, StockLineApi, DeliveryPhotoApi, JobPhotoApi, QuotePathApi, JobsNowApi, SignOffApi, SnagLocalApi, FaultsApi {
  /// A POST that only works something out: nothing is recorded, so nothing read before is out of date.
  Future<EngineResponse> askEngine(String path, Map<String, Object?> body);

  /// A POST that records something.
  Future<EngineResponse> tellEngine(String path, Map<String, Object?> body);
  Future<EngineResponse> read(String path);

  @override
  Future<EngineResponse> deliveryPhoto(Map<String, Object?> body) => tellEngine('/engine/deliveries/photo', body);
  @override
  Future<EngineResponse> quoteLocal(int quotationId, int itemId, bool local) => tellEngine('/engine/quotes/local', <String, Object?>{'quotationId': quotationId, 'itemId': itemId, 'local': local});
  @override
  Future<EngineResponse> snagLocal(int snagId, int itemId, bool local) => tellEngine('/engine/jobs/snag-local', <String, Object?>{'snagId': snagId, 'itemId': itemId, 'local': local});
  @override
  Future<EngineResponse> sendFault(Map<String, Object?> report) => tellEngine('/engine/faults', report);
  @override
  Future<EngineResponse> faults() => read('/engine/faults');
  @override
  Future<EngineResponse> faultPicture(int id) => read('/engine/faults/picture?id=$id');
  @override
  Future<EngineResponse> faultState(int id, String state) => tellEngine('/engine/faults/state', <String, Object?>{'id': id, 'state': state});
  @override
  Future<EngineResponse> jobPhoto(Map<String, Object?> body) => tellEngine('/engine/jobs/photo', body);
  @override
  Future<EngineResponse> stockOrderPlan(Map<String, Object?> ask) => askEngine('/engine/stock/order-plan', ask);
  @override
  Future<EngineResponse> findingKnown(String key) => tellEngine('/engine/insight/known', <String, Object?>{'key': key});
  @override
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft) => askEngine('/engine/quotes/draft', draft);
  @override
  Future<EngineResponse> quoteReopen(int quotationId) => askEngine('/engine/quotes/reopen', <String, Object?>{'quotationId': quotationId});
  @override
  Future<EngineResponse> quoteNext(int quotationId, {int? percent, int? amountMinor}) => askEngine('/engine/quotes/next', <String, Object?>{'quotationId': quotationId, if (amountMinor != null) 'amountMinor': amountMinor else if (percent != null) 'percent': percent});
  @override
  Future<EngineResponse> quoteMaterial(int quotationId, Map<String, Object?> say) => askEngine('/engine/quotes/material', <String, Object?>{'quotationId': quotationId, ...say});
  @override
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent}) => askEngine('/engine/quotes/products', <String, Object?>{'text': text, if (marginPercent != null) 'marginPercent': marginPercent});
  @override
  Future<EngineResponse> quoteSaid(String text, List<Object?> lines, {String? open}) => askEngine('/engine/quotes/said', <String, Object?>{'text': text, 'lines': lines, if (open != null) 'open': open});
  @override
  Future<EngineResponse> quotePhotos() => read('/engine/quotes/photos');
  @override
  Future<EngineResponse> jobSignOff(int jobId) => read('/engine/jobs/signoff?id=$jobId');
  @override
  Future<EngineResponse> jobShow(Map<String, Object?> body) => tellEngine('/engine/jobs/show', body);
  @override
  Future<EngineResponse> jobsNow() => read('/engine/jobs/now');
  @override
  Future<EngineResponse> quotePath() => read('/engine/quotes/path');
  @override
  Future<EngineResponse> quotePhotoAct(Map<String, Object?> act) => tellEngine('/engine/quotes/photos', act);
}
