// A RECORDED answer of the engine's margin read (reports.margin), for the demo app only (lib/engine_main.dart): the real engine was run over an invoice tied to a job with materials bought, stock issued and four hours of time logged, and its answer saved here as it came out. Nothing in it is invented by the app. The invoice is record 1, the one the demo already opens. It is not a live business.
const Map<String, String> demoMarginFixtures = <String, String>{
  // The demo's invoice list: the one invoice the demo can open (its figures are those of the recorded invoice #1 in engine_fixtures.dart).
  'assistant-invoices': r'''{"status": 200, "body": {"status": "ok", "result": {"invoices": [{"id": 1, "number": 1, "partyName": "Mokoena", "issuedOn": "2026-10-01", "grossMinor": 115000, "outstandingMinor": 85000}], "count": 1, "owingMinor": 85000, "truncated": false}}}''',
  'read:/engine/reports/margin?documentId=1': r'''{
  "status": 200,
  "body": {
    "status": "ok",
    "result": {
      "found": true,
      "jobId": 1,
      "description": "Lounge floor",
      "partyName": "Mokoena",
      "status": "open",
      "incomeMinor": 100000,
      "documents": [
        {
          "id": 1,
          "kind": "invoice"
        },
        {
          "id": 2,
          "kind": "expense"
        }
      ],
      "costShown": true,
      "warnings": [
        {
          "kind": "materials_and_stock",
          "text": "Materials bought for this job (R100.00) and stock issued to it (R360.00) are both counted as cost. If they are the same goods, one of them is counted twice."
        }
      ],
      "measure": "job_margin",
      "materialsOnly": {
        "costMinor": 46000,
        "profitMinor": 54000,
        "marginPercent": 54,
        "expensesMinor": 10000,
        "stockMinor": 36000
      },
      "withLabour": {
        "costMinor": 94000,
        "profitMinor": 6000,
        "marginPercent": 6,
        "labourMinor": 48000,
        "labourMinutes": 240
      },
      "labourLogged": true,
      "notFactored": [],
      "withheld": [],
      "sources": {
        "stock": [
          {
            "moveId": 2,
            "name": "Vinyl plank 4mm",
            "valueMinor": 36000,
            "occurredOn": "2026-09-29"
          }
        ],
        "time": [
          {
            "id": 16,
            "workedOn": "2026-09-30",
            "minutes": 240,
            "costMinor": 48000
          }
        ]
      },
      "derivedBy": "measures.marginFor"
    }
  }
}''',
};
