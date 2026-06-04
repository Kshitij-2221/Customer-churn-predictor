import http.server
import socketserver
import json
import csv
import os
import time
from urllib.parse import urlparse, parse_qs

PORT = 8080
CSV_FILE = 'Telco-Customer-Churn.csv'

# Deterministic Hash helper to index lists based on customerID
def deterministic_hash(s):
    return sum(ord(c) * (i + 1) for i, c in enumerate(s))

# Static mappings lists
COMPANIES = ['Nexus Systems', 'Centric Corp', 'Aegis Security', 'Veloce Logistics', 'Aura Health', 'ShopFlux', 'EduSphere', 'CloudPulse', 'BioGen', 'Garrison Tech']
FIRST_NAMES = ['Jane', 'John', 'Alice', 'Bob', 'Emma', 'David', 'Sophia', 'Michael', 'Emily', 'Robert']
LAST_NAMES = ['Miller', 'Davis', 'Chen', 'Ross', 'Watson', 'Jenkins', 'Smith', 'Jones', 'Garcia', 'Thomas']
CSMS = ['Sarah Jenkins', 'Michael Chen', 'David Ross', 'Emma Watson']
REGIONS = ['North America', 'Europe', 'APAC', 'LATAM']

# Standard base model performance indicators
MODEL_METRICS = {
    'version': 'v1.4.2',
    'precision': 82.4,
    'recall': 78.1,
    'aucRoc': 0.884,
    'f1Score': 0.802,
    'retrainedDate': '2026-05-15',
    'featureDrift': {
        'Usage Drop %': 0.08,
        'Login Frequency': 0.12,
        'Open Support Tickets': 0.05,
        'Payment Delay Days': 0.18,
        'NPS Score': 0.04
    },
    'driftStatus': 'Healthy'
}

class ChurnPredictor:
    def __init__(self):
        self.baseline_score = 30
        self.metrics = { **MODEL_METRICS }

    def calculate_score(self, c):
        score = self.baseline_score

        # 1. Usage Trend Change
        if c['usageDropPct'] > 0:
            score += c['usageDropPct'] * 0.45
        else:
            score += c['usageDropPct'] * 0.15

        # 2. Logins/wk (Baseline logins = 15)
        login_diff = 15 - c['loginFrequency']
        if login_diff > 0:
            score += login_diff * 1.8
        else:
            score += login_diff * 0.6

        # 3. Support Tickets
        score += c['openTickets'] * 3.5
        score += c['highSeverityTickets'] * 5.0

        # 4. Payments delay
        if c['paymentDelayDays'] > 0:
            score += c['paymentDelayDays'] * 1.5

        # 5. Contract proximity
        if c['contractRenewalMonths'] <= 3:
            score += (4 - c['contractRenewalMonths']) * 4.0
        elif c['contractRenewalMonths'] >= 9:
            score -= (c['contractRenewalMonths'] - 8) * 1.5

        # 6. Last CSM Contact
        if c['lastContactDays'] > 30:
            score += (c['lastContactDays'] - 30) * 0.25
        elif c['lastContactDays'] < 7:
            score -= 3.0

        # 7. NPS Rating
        nps_diff = 7 - c['npsScore']
        if nps_diff > 0:
            score += nps_diff * 4.0
        else:
            score += nps_diff * 2.5

        return max(0, min(100, int(round(score))))

    def get_shap(self, c):
        final_score = self.calculate_score(c)
        shap = []

        # Usage drop SHAP
        val = c['usageDropPct'] * 0.45 if c['usageDropPct'] > 0 else c['usageDropPct'] * 0.15
        shap.append({ 'feature': 'Usage Trend Change', 'value': round(val, 1) })

        # Login SHAP
        diff = 15 - c['loginFrequency']
        val = diff * 1.8 if diff > 0 else diff * 0.6
        shap.append({ 'feature': 'Login Frequency', 'value': round(val, 1) })

        # Support SHAP
        val = (c['openTickets'] * 3.5) + (c['highSeverityTickets'] * 5.0)
        shap.append({ 'feature': 'Support Issues', 'value': round(val, 1) })

        # Payment SHAP
        val = c['paymentDelayDays'] * 1.5 if c['paymentDelayDays'] > 0 else 0
        shap.append({ 'feature': 'Payment Delay', 'value': round(val, 1) })

        # Contract SHAP
        val = 0
        if c['contractRenewalMonths'] <= 3:
            val = (4 - c['contractRenewalMonths']) * 4.0
        elif c['contractRenewalMonths'] >= 9:
            val = -(c['contractRenewalMonths'] - 8) * 1.5
        shap.append({ 'feature': 'Contract Status', 'value': round(val, 1) })

        # Contact SHAP
        val = 0
        if c['lastContactDays'] > 30:
            val = (c['lastContactDays'] - 30) * 0.25
        elif c['lastContactDays'] < 7:
            val = -3.0
        shap.append({ 'feature': 'Outreach Frequency', 'value': round(val, 1) })

        # NPS SHAP
        diff = 7 - c['npsScore']
        val = diff * 4.0 if diff > 0 else diff * 2.5
        shap.append({ 'feature': 'Customer Sentiment (NPS)', 'value': round(val, 1) })

        # Balancing check to absorb rounding discrepancies
        shap_sum = sum(s['value'] for s in shap)
        diff = final_score - (self.baseline_score + shap_sum)
        if abs(diff) > 0.05:
            # Adjust the largest absolute component
            max_idx = max(range(len(shap)), key=lambda idx: abs(shap[idx]['value']))
            shap[max_idx]['value'] = round(shap[max_idx]['value'] + diff, 1)

        # Exclude flat values and sort
        shap = [s for s in shap if abs(s['value']) >= 0.1]
        shap.sort(key=lambda s: abs(s['value']), reverse=True)
        return shap

# Initialize ML Class
predictor = ChurnPredictor()
customers_db = {}

# Parse CSV and populate Saas metrics deterministically
def load_telco_data():
    if not os.path.exists(CSV_FILE):
        print(f"Error: dataset file '{CSV_FILE}' not found in workspace!")
        return

    print("Parsing Telco-Customer-Churn dataset...")
    count = 0
    with open(CSV_FILE, mode='r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        for row in reader:
            cid = row['customerID']
            h = deterministic_hash(cid)

            # MRR & plan mapping
            mrr = float(row['MonthlyCharges'])
            arr = mrr * 12
            contract = row['Contract']
            plan = 'Basic'
            if contract == 'One year':
                plan = 'Pro'
            elif contract == 'Two year':
                plan = 'Enterprise'

            # Internet service to industry cohort
            isrv = row['InternetService']
            industry = 'SaaS'
            if isrv == 'Fiber optic':
                industry = 'Cybersecurity'
            elif isrv == 'DSL':
                industry = 'Fintech'

            # Churn correlation helpers
            has_churned = row['Churn'] == 'Yes'

            # Support tickets based on TechSupport column
            tsup = row['TechSupport']
            if tsup == 'No':
                open_tix = (h % 4) + 1 if not has_churned else (h % 5) + 4
            else:
                open_tix = h % 2 if not has_churned else (h % 3) + 1

            # Delays based on payment methods
            pmtd = row['PaymentMethod']
            is_manual_pay = 'check' in pmtd.lower()
            if is_manual_pay and has_churned:
                pay_delay = (h % 25) + 10
            elif is_manual_pay:
                pay_delay = h % 8
            else:
                pay_delay = 0

            # Renewal months mapping
            if contract == 'Month-to-month':
                renew_months = 1
            elif contract == 'One year':
                renew_months = (h % 11) + 2
            else:
                renew_months = (h % 20) + 4

            # Customer signals
            if has_churned:
                usage_drop = (h % 40) + 30
                logins = h % 4
                nps = (h % 4) + 2
                contact_days = (h % 60) + 30
            else:
                usage_drop = (h % 25) - 10
                logins = (h % 20) + 15
                nps = (h % 3) + 8
                contact_days = (h % 14) + 2

            comp = f"{COMPANIES[h % len(COMPANIES)]} {cid.split('-')[0]}"
            cname = f"{FIRST_NAMES[h % len(FIRST_NAMES)]} {LAST_NAMES[h % len(LAST_NAMES)]}"

            # Score history
            c_mock = {
                'id': cid,
                'companyName': comp,
                'contactName': cname,
                'contactEmail': f"{cname.lower().replace(' ', '.')}@company.com",
                'industry': industry,
                'region': REGIONS[h % len(REGIONS)],
                'plan': plan,
                'mrr': mrr,
                'arr': arr,
                'csm': CSMS[h % len(CSMS)],
                'lastContactDays': contact_days,
                'usageDropPct': usage_drop,
                'loginFrequency': logins,
                'openTickets': open_tix,
                'highSeverityTickets': 1 if (open_tix > 2 and h % 2 == 0) else 0,
                'paymentDelayDays': pay_delay,
                'contractRenewalMonths': renew_months,
                'npsScore': nps,
                'interventions': [],
                'telcoChurn': has_churned
            }

            # Generate trend history
            base_score = predictor.calculate_score(c_mock)
            score_history = []
            for i in range(7):
                offset = (h + i) % 11 - 5 # variance
                score_history.append(max(0, min(100, base_score + offset)))
            
            c_mock['scoreHistory'] = score_history
            customers_db[cid] = c_mock
            count += 1

    print(f"Loaded {count} Telco accounts successfully.")

class APIHandler(http.server.BaseHTTPRequestHandler):
    def end_headers(self):
        # Enable CORS headers for development
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        
        # 1. API: List Customers
        if url.path == '/api/customers':
            query = parse_qs(url.query)
            search = query.get('search', [''])[0].lower()
            risk_filter = query.get('risk', ['ALL'])[0]
            csm_filter = query.get('csm', ['ALL'])[0]
            ind_filter = query.get('industry', ['ALL'])[0]

            filtered = []
            for cid, c in customers_db.items():
                score = predictor.calculate_score(c)
                
                # Check search matches
                match_search = search in c['companyName'].lower() or search in c['contactName'].lower() or search in cid.lower()
                
                # Check risk tiers
                match_risk = True
                if risk_filter == 'HIGH':
                    match_risk = score >= 70
                elif risk_filter == 'MED':
                    match_risk = score >= 30 and score < 70
                elif risk_filter == 'LOW':
                    match_risk = score < 30

                match_csm = csm_filter == 'ALL' or c['csm'] == csm_filter
                match_ind = ind_filter == 'ALL' or c['industry'] == ind_filter

                if match_search and match_risk and match_csm and match_ind:
                    # Append item including calculated score
                    c_copy = { **c }
                    c_copy['scoreHistory'] = c['scoreHistory'][:-1] + [score]
                    filtered.append(c_copy)

            # Sort by score descending
            filtered.sort(key=lambda item: item['scoreHistory'][-1], reverse=True)

            # Aggregate stats in python before slicing
            total_customers = len(filtered)
            total_score_sum = sum(predictor.calculate_score(c) for c in filtered)
            total_arr = sum(c['arr'] for c in filtered)
            expected_loss = sum(c['arr'] * (predictor.calculate_score(c) / 100.0) for c in filtered)
            avg_risk = int(round(total_score_sum / total_customers)) if total_customers > 0 else 0
            playbooks_count = sum(len(c['interventions']) for c in filtered)

            result = {
                'customers': filtered[:200], # Slice to top 200 for frontend snappiness
                'stats': {
                    'total': total_customers,
                    'avgRisk': avg_risk,
                    'expectedLoss': expected_loss,
                    'totalARR': total_arr,
                    'interventions': playbooks_count
                }
            }

            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(result).encode('utf-8'))
            return

        # 2. API: Model Metrics Check
        elif url.path == '/api/model/metrics':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(predictor.metrics).encode('utf-8'))
            return

        # 3. API: Analytics Charts Data Aggregator
        elif url.path == '/api/analytics/charts':
            plan_counts = { 'Basic': { 'total': 0, 'sum': 0 }, 'Pro': { 'total': 0, 'sum': 0 }, 'Enterprise': { 'total': 0, 'sum': 0 } }
            ind_stats = {}
            detractors = 0
            passives = 0
            promoters = 0
            
            for cid, c in customers_db.items():
                score = predictor.calculate_score(c)
                
                # Plan mapping
                p = c['plan']
                if p in plan_counts:
                    plan_counts[p]['total'] += 1
                    plan_counts[p]['sum'] += score
                    
                # Industry mapping
                ind = c['industry']
                if ind not in ind_stats:
                    ind_stats[ind] = { 'total': 0, 'sum': 0 }
                ind_stats[ind]['total'] += 1
                ind_stats[ind]['sum'] += score
                
                # NPS mapping
                n = c['npsScore']
                if n <= 6: detractors += 1
                elif n <= 8: passives += 1
                else: promoters += 1
                
            plan_avg = { p: int(round(plan_counts[p]['sum'] / plan_counts[p]['total'])) if plan_counts[p]['total'] > 0 else 0 for p in plan_counts }
            ind_avg = { ind: int(round(ind_stats[ind]['sum'] / ind_stats[ind]['total'])) if ind_stats[ind]['total'] > 0 else 0 for ind in ind_stats }
            
            res = {
                'planAvg': plan_avg,
                'indAvg': ind_avg,
                'nps': { 'detractors': detractors, 'passives': passives, 'promoters': promoters }
            }
            
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(res).encode('utf-8'))
            return

        # 4. API: Get Single Customer Details
        elif url.path.startswith('/api/customers/'):
            cid = url.path.split('/')[-1]
            if cid in customers_db:
                c = customers_db[cid]
                score = predictor.calculate_score(c)
                c_copy = { **c }
                c_copy['scoreHistory'] = c['scoreHistory'][:-1] + [score]
                c_copy['shap'] = predictor.get_shap(c)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(c_copy).encode('utf-8'))
            else:
                self.send_response(404)
                self.end_headers()
            return

        # 3. Static Router
        else:
            filepath = url.path.lstrip('/')
            if not filepath or filepath == 'index.html':
                filepath = 'index.html'

            if os.path.exists(filepath) and os.path.isfile(filepath):
                # Map standard content types
                mimetype = 'text/html'
                if filepath.endswith('.css'): mimetype = 'text/css'
                elif filepath.endswith('.js'): mimetype = 'application/javascript'
                elif filepath.endswith('.csv'): mimetype = 'text/csv'

                self.send_response(200)
                self.send_header('Content-Type', mimetype)
                self.end_headers()
                with open(filepath, 'rb') as f:
                    self.wfile.write(f.read())
            else:
                self.send_response(404)
                self.end_headers()
                self.wfile.write(b"404 - File Not Found")
            return

    def do_POST(self):
        url = urlparse(self.path)
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)

        # 1. API: Reset Database
        if url.path == '/api/customers/reset':
            load_telco_data()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({ 'success': True }).encode('utf-8'))
            return

        # 2. API: Predict Simulator Score (receives metrics object)
        elif url.path == '/api/model/predict':
            c_metrics = json.loads(post_data.decode('utf-8'))
            score = predictor.calculate_score(c_metrics)
            shap = predictor.get_shap(c_metrics)

            res = { 'score': score, 'shap': shap }
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(res).encode('utf-8'))
            return

        # 2. API: Retrain ML Model (streams epoch log lines)
        elif url.path == '/api/model/retrain':
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain')
            self.send_header('Transfer-Encoding', 'chunked')
            self.end_headers()

            def send_chunk(text):
                chunk = f"{len(text):X}\r\n{text}\r\n"
                self.wfile.write(chunk.encode('utf-8'))
                self.wfile.flush()

            send_chunk("> Epoch 0/100 | Start hyperparameter grid-search...\n")
            time.sleep(0.1)

            for i in range(10, 101, 10):
                train_loss = 0.45 * (0.9 ** (i/10)) + 0.02
                val_loss = 0.48 * (0.91 ** (i/10)) + 0.03
                send_chunk(f"> Epoch {i}/100 | Training Loss: {train_loss:.4f} | Validation Loss: {val_loss:.4f}\n")
                time.sleep(0.08)

            # Update Metrics
            predictor.metrics['precision'] = min(98.5, predictor.metrics['precision'] + 0.8)
            predictor.metrics['recall'] = min(97.0, predictor.metrics['recall'] + 1.2)
            predictor.metrics['aucRoc'] = min(0.99, predictor.metrics['aucRoc'] + 0.005)
            predictor.metrics['f1Score'] = min(0.99, predictor.metrics['f1Score'] + 0.008)
            predictor.metrics['version'] = f"v1.5.0"
            predictor.metrics['retrainedDate'] = time.strftime('%Y-%m-%d')
            predictor.metrics['driftStatus'] = 'Healthy'

            # Rescale customer scores to simulate retraining update
            for cid in customers_db:
                c = customers_db[cid]
                new_score = predictor.calculate_score(c)
                c['scoreHistory'].pop(0)
                c['scoreHistory'].append(new_score)

            send_chunk("\n> Model Retraining Job succeeded!\n")
            send_chunk(f"> Upgraded model weight weights to version {predictor.metrics['version']}\n")
            
            # Send end chunk signals
            self.wfile.write(b"0\r\n\r\n")
            return

        # 3. API: Log Customer Success Outreach
        elif url.path.endswith('/interventions'):
            cid = url.path.split('/')[-2]
            if cid in customers_db:
                c = customers_db[cid]
                payload = json.loads(post_data.decode('utf-8'))

                new_intervention = {
                    'date': time.strftime('%Y-%m-%d'),
                    'type': payload.get('type', 'CS Outreach'),
                    'details': payload.get('details', 'Outreach logged.'),
                    'csm': c['csm']
                }
                c['interventions'].insert(0, new_intervention)

                # Simulate successful resolution: lower risk metrics
                c['lastContactDays'] = 0
                if c['openTickets'] > 0: c['openTickets'] -= 1
                if c['paymentDelayDays'] > 0: c['paymentDelayDays'] = max(0, c['paymentDelayDays'] - 5)
                if c['usageDropPct'] > 15: c['usageDropPct'] = int(c['usageDropPct'] * 0.8)
                c['highSeverityTickets'] = 0

                # Recalculate score and save
                score = predictor.calculate_score(c)
                c['scoreHistory'][-1] = score

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({ 'success': True, 'customer': c }).encode('utf-8'))
            else:
                self.send_response(404)
                self.end_headers()
            return

        # 4. API: Spike Customer Churn Risk
        elif url.path.endswith('/spike'):
            cid = url.path.split('/')[-2]
            if cid in customers_db:
                c = customers_db[cid]
                
                # Spike metrics
                c['usageDropPct'] = min(85, c['usageDropPct'] + 35)
                c['openTickets'] = min(10, c['openTickets'] + 3)
                c['loginFrequency'] = max(1, c['loginFrequency'] - 5)
                
                # Recalculate score and save
                score = predictor.calculate_score(c)
                c['scoreHistory'].pop(0)
                c['scoreHistory'].append(score)
                
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({ 'success': True, 'customer': c }).encode('utf-8'))
            else:
                self.send_response(404)
                self.end_headers()
            return
            
        else:
            self.send_response(404)
            self.end_headers()

def run_server():
    load_telco_data()
    # Allow address reuse to avoid port locking
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), APIHandler) as httpd:
        print(f"Backend Server running at: http://localhost:{PORT}")
        httpd.serve_forever()

if __name__ == '__main__':
    run_server()
