#include <iostream>
#include <string>
#include <unordered_map>
#include <mutex>
#include <random>
#include <sstream>
#include <iomanip>
#include <chrono>
#include <fstream>
#include <algorithm>
#include "httplib.h"
#include "json.hpp"

#define REPORT_SERVER
#include "user.cpp"

using json = nlohmann::json;
using namespace std;

struct Session {
    string username;
    time_t expires;
};

unordered_map<string, Session> sessions;
map<string, vector<time_t>> loginFails, signupHits;
mutex appMutex;
static const long long SESSION_SECONDS = 30LL * 24 * 3600;

string generateToken() {
    random_device rd;
    ostringstream out;
    out << hex << setfill('0');
    for (int i = 0; i < 8; i++) out << setw(8) << rd();
    return out.str();
}

string getToken(const httplib::Request& req) {
    if (!req.has_header("Authorization")) return "";
    string auth = req.get_header_value("Authorization"), prefix = "Bearer ";
    if (auth.size() <= prefix.size() || auth.compare(0, prefix.size(), prefix) != 0) return "";
    string token = auth.substr(prefix.size());
    return (token.find_first_of(" \t\r\n") != string::npos) ? "" : token;
}

void sendJson(httplib::Response& res, int status, const json& body) {
    res.status = status;
    res.set_content(body.dump(-1, ' ', false, json::error_handler_t::replace), "application/json; charset=utf-8");
}

void sendError(httplib::Response& res, int status, const string& message) {
    sendJson(res, status, {{"error", message}});
}

json parseBody(const httplib::Request& req) {
    json body = json::parse(req.body, nullptr, false);
    if (body.is_discarded() || !body.is_object()) return json::object();
    return body;
}

// too many tries from one address inside the window?
bool tooMany(map<string, vector<time_t>>& hits, const string& ip, int windowSeconds, size_t limit) {
    time_t now = time(nullptr);
    vector<time_t>& v = hits[ip];
    v.erase(remove_if(v.begin(), v.end(), [&](time_t t) { return now - t >= windowSeconds; }), v.end());
    return v.size() >= limit;
}

// returns the logged in user of this request, or nullptr after answering 401 / 403
User* authenticate(ReportSystem& rs, const httplib::Request& req, httplib::Response& res, bool needApprover = false) {
    string token = getToken(req);
    if (token.empty()) {
        sendError(res, 401, "ورود لازم است");
        return nullptr;
    }
    auto it = sessions.find(token);
    if (it == sessions.end()) {
        sendError(res, 401, "ورود لازم است");
        return nullptr;
    }
    if (it->second.expires < time(nullptr)) {
        sessions.erase(it);
        sendError(res, 401, "نشست شما تمام شده است؛ دوباره وارد شوید");
        return nullptr;
    }
    User* u = rs.findUser(it->second.username);
    if (u == nullptr) {
        sessions.erase(it);
        sendError(res, 401, "ورود لازم است");
        return nullptr;
    }
    if (needApprover && !u->isApprover()) {
        sendError(res, 403, "دسترسی ندارید");
        return nullptr;
    }
    return u;
}

string newSession(const string& username) {
    string token = generateToken();
    sessions[token] = {username, time(nullptr) + SESSION_SECONDS};
    return token;
}

void dropSessions(const string& username, const string& keepToken = "") {
    for (auto it = sessions.begin(); it != sessions.end();) {
        if (it->second.username == username && it->first != keepToken) it = sessions.erase(it);
        else ++it;
    }
}

// behind a reverse proxy (Caddy / nginx) every request comes from 127.0.0.1, so the real address is taken from X-Forwarded-For
string clientIp(const httplib::Request& req) {
    string ip = req.remote_addr;
    if ((ip == "127.0.0.1" || ip == "::1") && req.has_header("X-Forwarded-For")) {
        string f = req.get_header_value("X-Forwarded-For");
        size_t comma = f.find(',');
        f = trimText(comma == string::npos ? f : f.substr(0, comma));
        if (!f.empty() && f.size() < 64) return f;
    }
    return ip;
}

string lowerText(string s) {
    transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return tolower(c); });
    return s;
}

json reportJson(const Report& r) {
    json acts = json::array();
    for (const Activity& a : r.getActivities()) {
        acts.push_back({{"type", a.getType()}, {"axis", a.getAxis()}, {"km_start", numberOrNull(a.getKmStart())}, {"km_end", numberOrNull(a.getKmEnd())},
                        {"length", numberOrNull(a.getLength())}, {"area", numberOrNull(a.getArea())}, {"tons", numberOrNull(a.getTons())},
                        {"side", a.getSide()}, {"line", a.getLine()}, {"notes", a.getNotes()}});
    }
    return {{"id", r.getReportId()}, {"date", r.getDate()}, {"contract", r.getContract()}, {"supervisor", r.getSupervisor()},
            {"status", lowerText(r.getStatus())}, {"reason", textOrNull(r.getRejectReason())}, {"reviewer", textOrNull(r.getReviewer())},
            {"created", r.getCreatedAt()}, {"reviewed", textOrNull(r.getReviewedAt())}, {"activities", acts}};
}

string persianSignUpError(const string& e) {
    if (startsWith(e, "Invalid username")) return "نام کاربری نامعتبر است (۳ تا ۳۲ نویسه: حروف انگلیسی، عدد، _ یا .)";
    if (startsWith(e, "Password")) return "رمز باید حداقل ۴ نویسه باشد";
    if (startsWith(e, "Full name")) return "نام و نام خانوادگی را وارد کنید";
    if (startsWith(e, "User already exists")) return "این نام کاربری قبلاً ثبت شده است";
    return "ثبت‌نام انجام نشد";
}

bool readFile(const string& path, string& out) {
    ifstream f(path, ios::binary);
    if (!f.is_open()) return false;
    stringstream ss;
    ss << f.rdbuf();
    out = ss.str();
    return true;
}

int main() {
    Transport quiet;
    ReportSystem rs(&quiet);
    UserStorage userStorage;
    if (!userStorage.loadUser(rs.getUsers())) {
        int imported = rs.importConfigUsers();
        if (imported > 0) cout << imported << " account(s) from config.json were imported." << endl;
    }
    rs.syncOrderCounter();

    int port = 8080;
    string host = "0.0.0.0", webDir = "../webapp";
    {
        ifstream f("config.json");
        json cfg = json::parse(f, nullptr, false);
        if (cfg.is_object()) {
            if (cfg.contains("port") && cfg["port"].is_number_integer()) port = cfg["port"].get<int>();
            if (cfg.contains("host") && cfg["host"].is_string()) host = cfg["host"].get<string>();
            if (cfg.contains("webapp_dir") && cfg["webapp_dir"].is_string()) webDir = cfg["webapp_dir"].get<string>();
        }
    }

    httplib::Server server;
    server.set_payload_max_length(1024 * 1024);
    if (!server.set_mount_point("/app", webDir)) {
        cout << "Error: webapp folder not found: " << webDir << endl;
        return 1;
    }
    server.Get("/", [&](const httplib::Request&, httplib::Response& res) { res.set_redirect("/app/"); });
    server.Get("/app", [&](const httplib::Request&, httplib::Response& res) { res.set_redirect("/app/"); });
    server.set_post_routing_handler([&](const httplib::Request& req, httplib::Response& res) {
        res.set_header("X-Content-Type-Options", "nosniff");
        res.set_header("X-Frame-Options", "DENY");
        res.set_header("Referrer-Policy", "no-referrer");
        if (req.path.rfind("/api/", 0) == 0) {
            res.set_header("Cache-Control", "no-store");
        } else {
            res.set_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'");
        }
    });

    // ---------- accounts ----------
    server.Post("/api/signup", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string ip = clientIp(req);
        if (tooMany(signupHits, ip, 3600, 10)) return sendError(res, 429, "تعداد ثبت‌نام از این دستگاه زیاد است؛ بعداً امتحان کنید");
        json body = parseBody(req);
        signupHits[ip].push_back(time(nullptr));
        string username = jsonString(body, "username"), password = jsonString(body, "password"), name = jsonString(body, "name");
        string error;
        if (!rs.SignUp(username, password, name, error)) {
            return sendError(res, error == "User already exists" ? 409 : 400, persianSignUpError(error));
        }
        User* u = rs.findUser(username);
        sendJson(res, 200, {{"token", newSession(username)}, {"name", u->getFullName()}, {"role", lowerText(u->getRole())}, {"username", username}});
    });

    server.Post("/api/login", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string ip = clientIp(req);
        if (tooMany(loginFails, ip, 600, 10)) return sendError(res, 429, "تلاش بیش از حد؛ چند دقیقه بعد دوباره امتحان کنید");
        json body = parseBody(req);
        string username = trimText(jsonString(body, "username"));
        string password = body.contains("password") ? jsonString(body, "password") : jsonString(body, "pin");
        User* u = rs.findUser(username);
        if (u == nullptr || !u->checkPassWord(password)) {
            loginFails[ip].push_back(time(nullptr));
            return sendError(res, 401, "نام کاربری یا رمز اشتباه است");
        }
        sendJson(res, 200, {{"token", newSession(username)}, {"name", u->getFullName()}, {"role", lowerText(u->getRole())}, {"username", username}});
    });

    server.Post("/api/logout", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        sessions.erase(getToken(req));
        sendJson(res, 200, {{"ok", true}});
    });

    server.Post("/api/password", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        json body = parseBody(req);
        string oldPass = jsonString(body, "old"), newPass = jsonString(body, "new");
        if (!u->checkPassWord(oldPass)) return sendError(res, 400, "رمز فعلی درست نیست");
        if (newPass.length() < 4) return sendError(res, 400, "رمز جدید باید حداقل ۴ نویسه باشد");
        u->setHashPassword(sha256(newPass));
        rs.saveUsers();
        dropSessions(u->getUsername(), getToken(req));
        sendJson(res, 200, {{"ok", true}});
    });

    // ---------- supervisor ----------
    server.Get("/api/meta", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        json cs = json::array();
        for (const Contract& c : rs.getContracts()) {
            if (!u->canUseContract(c.number)) continue;
            vector<string> ax = c.axes;
            if (ax.empty()) {
                for (const Axis& a : rs.getAxes()) ax.push_back(a.name);
            }
            cs.push_back({{"number", c.number}, {"contractor", c.contractor}, {"consultant", c.consultant}, {"title", c.title}, {"axes", ax}});
        }
        json acts = json::array();
        for (const ActivityType& a : rs.getActivityTypes()) acts.push_back({{"name", a.name}, {"include", a.include}});
        sendJson(res, 200, {{"name", u->getFullName()}, {"username", u->getUsername()}, {"role", lowerText(u->getRole())},
                            {"contracts", cs}, {"activities", acts}, {"sides", SIDES}, {"lines", LINES}});
    });

    server.Post("/api/report", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        json body = parseBody(req);
        rs.setLoggedIn(u);
        SubmitResult r = rs.SubmitFromJson(body);
        rs.setLoggedIn(nullptr);
        int code = r.ok ? 200 : (r.duplicate ? 409 : (r.forbidden ? 403 : 400));
        sendJson(res, code, {{"ok", r.ok}, {"sid", r.ok ? json(r.sid) : json(nullptr)}, {"errors", r.errors}, {"warnings", r.warnings}});
    });

    server.Get("/api/reports", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string scope = req.has_param("scope") ? req.get_param_value("scope") : "mine";
        User* u = authenticate(rs, req, res, scope != "mine");
        if (!u) return;
        json out = json::array();
        if (scope == "pending") {
            for (Report* r : rs.GetPendingReports()) out.push_back(reportJson(*r));
        }
        else if (scope == "all") {
            string status = req.has_param("status") ? lowerText(req.get_param_value("status")) : "";
            vector<Report>& all = rs.getReports();
            int count = 0;
            for (int i = (int)all.size() - 1; i >= 0 && count < 300; i--) {
                if (all[i].getStatus() == "SUPERSEDED") continue;
                if (!status.empty() && lowerText(all[i].getStatus()) != status) continue;
                out.push_back(reportJson(all[i]));
                count++;
            }
        }
        else {
            rs.setLoggedIn(u);
            for (Report* r : rs.GetMyReports()) out.push_back(reportJson(*r));
            rs.setLoggedIn(nullptr);
        }
        sendJson(res, 200, out);
    });

    server.Post("/api/cancel", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        json body = parseBody(req);
        Report* rep = rs.findReport(body.value("id", 0));
        if (rep == nullptr || rep->getSender() != u->getUsername()) return sendError(res, 404, "گزارش پیدا نشد");
        if (rep->getStatus() != "PENDING") return sendError(res, 400, "فقط گزارش در انتظار تأیید قابل لغو است");
        rep->setStatus("CANCELLED");
        rs.saveReports();
        sendJson(res, 200, {{"ok", true}});
    });

    // ---------- approver ----------
    server.Post("/api/review", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res, true);
        if (!u) return;
        json body = parseBody(req);
        string action = jsonString(body, "action") == "approve" ? "approve" : "reject";
        string message;
        bool ok = rs.ReviewReport(body.value("id", 0), action, u->getFullName(), jsonString(body, "reason"), message);
        sendJson(res, ok ? 200 : 400, {{"ok", ok}, {"message", message}});
    });

    server.Get("/api/users", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res, true);
        if (!u) return;
        json out = json::array();
        for (User* x : rs.getUsers()) {
            out.push_back({{"username", x->getUsername()}, {"name", x->getFullName()}, {"role", lowerText(x->getRole())},
                           {"contracts", x->getContracts()}, {"me", x == u}});
        }
        sendJson(res, 200, out);
    });

    server.Post("/api/users/update", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true);
        if (!me) return;
        json body = parseBody(req);
        User* target = rs.findUser(jsonString(body, "username"));
        if (target == nullptr) return sendError(res, 404, "کاربر پیدا نشد");
        if (body.contains("role")) {
            string role = jsonString(body, "role") == "approver" ? "APPROVER" : "SUPERVISOR";
            if (target == me && role != me->getRole()) return sendError(res, 400, "نقش حساب خودتان را نمی‌توانید تغییر دهید");
            target->setRole(role);
        }
        if (body.contains("contracts") && body["contracts"].is_array()) {
            vector<string> cs;
            for (const auto& c : body["contracts"]) {
                string n = removeSpaces(normalizeText(jsonText(c)));
                if (!n.empty()) cs.push_back(n);
            }
            target->setContracts(cs);
        }
        if (body.contains("password") && body["password"].is_string()) {
            string pw = body["password"].get<string>();
            if (pw.length() < 4) return sendError(res, 400, "رمز باید حداقل ۴ نویسه باشد");
            target->setHashPassword(sha256(pw));
            dropSessions(target->getUsername(), target == me ? getToken(req) : "");
        }
        rs.saveUsers();
        sendJson(res, 200, {{"ok", true}});
    });

    server.Get("/api/export", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res, true);
        if (!u) return;
        string format = req.has_param("format") ? req.get_param_value("format") : "csv";
        rs.exportRecords();
        string path = (format == "xlsx") ? rs.getOutputXlsx() : rs.getExportDir() + "/records.csv";
        string data;
        if (!readFile(path, data)) {
            return sendError(res, 404, format == "xlsx" ? "فایل اکسل ساخته نشده است (xlsx_command در config.json را فعال کنید)" : "خروجی ساخته نشد");
        }
        res.set_header("Content-Disposition", format == "xlsx" ? "attachment; filename=\"report-summary.xlsx\"" : "attachment; filename=\"report-records.csv\"");
        res.set_content(data, format == "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8");
    });

    cout << "Server running on http://" << host << ":" << port << "/app/" << endl;
    if (!server.listen(host, port)) {
        cout << "Error: could not listen on " << host << ":" << port << " (port in use?)" << endl;
        return 1;
    }
    return 0;
}
