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
    chrono::steady_clock::time_point lastActivity;
};

unordered_map<string, Session> sessions;
map<string, vector<time_t>> loginFails, signupHits;
mutex appMutex;
static long long sessionTimeoutSeconds = 2 * 60 * 60;   // 2 hours; can be overridden by config.json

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
    sendJson(res, status, {{"ok", false}, {"error", message}});
}

// {"ok":true,"message":...,"data":...}  (same envelope as the bank server)
void sendOk(httplib::Response& res, int status, const string& message, const json& data = json(nullptr)) {
    json body = {{"ok", true}};
    if (!message.empty()) body["message"] = message;
    if (!data.is_null()) body["data"] = data;
    sendJson(res, status, body);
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

// returns the logged in user of this request, or nullptr after answering 401 / 403 (messages as in the bank server)
User* authenticate(ReportSystem& rs, const httplib::Request& req, httplib::Response& res, bool needApprover = false, bool needHost = false) {
    string token = getToken(req);
    if (token.empty()) {
        sendError(res, 401, "Unauthorized");
        return nullptr;
    }
    auto it = sessions.find(token);
    if (it == sessions.end()) {
        sendError(res, 401, "Invalid token");
        return nullptr;
    }
    auto now = chrono::steady_clock::now();
    if (chrono::duration_cast<chrono::seconds>(now - it->second.lastActivity).count() >= sessionTimeoutSeconds) {
        sessions.erase(it);
        sendError(res, 401, "Session expired");
        return nullptr;
    }
    User* u = rs.findUser(it->second.username);
    if (u == nullptr) {
        sessions.erase(it);
        sendError(res, 401, "Invalid token");
        return nullptr;
    }
    it->second.lastActivity = now;
    if ((needApprover && !u->isApprover()) || (needHost && !u->isHost())) {
        sendError(res, 403, "Access denied");
        return nullptr;
    }
    return u;
}

string newSession(const string& username) {
    string token = generateToken();
    sessions[token] = {username, chrono::steady_clock::now()};
    return token;
}

void purgeExpiredSessions() {
    auto now = chrono::steady_clock::now();
    for (auto it = sessions.begin(); it != sessions.end();) {
        if (chrono::duration_cast<chrono::seconds>(now - it->second.lastActivity).count() >= sessionTimeoutSeconds) it = sessions.erase(it);
        else ++it;
    }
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
        acts.push_back({{"type", a.getType()}, {"axis", a.getAxis()},{"county", a.getCounty()}, {"km_start", numberOrNull(a.getKmStart())}, {"km_end", numberOrNull(a.getKmEnd())},
                        {"length", numberOrNull(a.getLength())}, {"area", numberOrNull(a.getArea())}, {"tons", numberOrNull(a.getTons())},
                        {"side", a.getSide()}, {"line", a.getLine()}, {"notes", a.getNotes()}});
    }
    const json& head = r.getHead();
    string workshopStatus = jsonString(head, "workshop_status");
    string inactiveReason = jsonString(head, "inactive_reason");
    return {{"id", r.getReportId()}, {"date", r.getDate()}, {"contract", r.getContract()}, {"supervisor", r.getSupervisor()},
            {"status", lowerText(r.getStatus())}, {"reason", textOrNull(r.getRejectReason())}, {"reviewer", textOrNull(r.getReviewer())},
            {"workshop_status", workshopStatus.empty() ? "active" : workshopStatus}, {"inactive_reason", textOrNull(inactiveReason)},
            {"created", r.getCreatedAt()}, {"reviewed", textOrNull(r.getReviewedAt())}, {"activities", acts}, {"attachments", r.getHead().value("attachments", json::array())}};
}

// SignUp() explains itself in long sentences; the API answers with the short bank-style messages
string signUpMessage(const string& e) {
    if (startsWith(e, "Invalid username")) return "Invalid username";
    if (startsWith(e, "Invalid national code")) return "Invalid national code";
    if (startsWith(e, "Invalid mobile")) return "Invalid mobile number";
    if (startsWith(e, "Password")) return "Password must be at least 4 characters";
    if (startsWith(e, "Full name")) return "Full name is required";
    return e;
}

json userJson(User* u) {
    return {{"username", u->getUsername()}, {"full_name", u->getFullName()}, {"role", lowerText(u->getRole())}};
}

// status code for the short English error messages of the core
int errorStatus(const string& e) {
    if (e == "User not found" || e == "Contract not found") return 404;
    if (e == "Access denied") return 403;
    if (startsWith(e, "User already") || startsWith(e, "Contract already") || e == "Contract has reports" ||
        e == "National code already registered" || e == "Phone number already registered" || startsWith(e, "Unassign")) return 409;
    return 422;
}

// axes can arrive as a list, or as one text separated by new lines / commas
vector<string> axesFrom(const json& v) {
    vector<string> out;
    if (v.is_array()) {
        for (const auto& a : v) out.push_back(jsonText(a));
    }
    else if (v.is_string()) {
        string cur;
        for (char ch : v.get<string>()) {
            if (ch == '\n' || ch == ',') { out.push_back(cur); cur.clear(); }
            else cur += ch;
        }
        out.push_back(cur);
    }
    return out;
}

json contractJson(ReportSystem& rs, const Contract& c, User* viewer) {
    User* s = rs.findUser(c.supervisorUsername);
    User* a = rs.adminOf(s);
    double consumedTons = 0.0;
    for (const Report& report : rs.getReports()) {
        if (report.getContract() != c.number || report.getStatus() != "APPROVED") continue;
        bool canViewReport = viewer && (viewer->isHost() ||
            (viewer->getRole() == "APPROVER" && rs.isUnderAdmin(report, viewer)) ||
            (viewer->getRole() == "SUPERVISOR" && report.getSender() == viewer->getUsername()));
        if (!canViewReport) continue;
        for (const Activity& activity : report.getActivities()) {
            if (!activity.getTons().has_value()) continue;
            double value = activity.getTons().value();
            if (isfinite(value) && value > 0) consumedTons += value;
        }
    }
    double percent = c.totalAsphaltTons > 0 ? consumedTons / c.totalAsphaltTons * 100.0 : 0.0;
    return {{"number", c.number}, {"date", c.date}, {"title", c.title}, {"axes", c.axes}, {"contractor", c.contractor}, {"consultant", c.consultant}, {"consultant_id", c.consultantId}, {"hoza", c.hoza},
            {"total_asphalt_tons", c.totalAsphaltTons}, {"consumed_asphalt_tons", consumedTons},
            {"consumption_percent", percent}, {"over_limit", percent > 125.0},
            {"supervisor", s ? s->getUsername() : ""}, {"supervisor_name", rs.supervisorNameOf(c)},
            {"admin", a ? a->getUsername() : ""}, {"admin_name", a ? a->getFullName() : ""}};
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
    // Consultants are independent records; contracts and resident supervisors reference their stable IDs.
    json consultantRows = json::array();
    {
        string consultantText;
        if (readFile("consultants.json", consultantText)) {
            json saved = json::parse(consultantText, nullptr, false);
            if (saved.is_object() && saved.contains("Consultants") && saved["Consultants"].is_array()) consultantRows = saved["Consultants"];
            else if (saved.is_array()) consultantRows = saved;
        }
    }
    auto saveConsultants = [&]() { return writeJsonFile("consultants.json", json{{"Consultants", consultantRows}}); };
    auto consultantById = [&](const string& id) -> json* {
        for (auto& item : consultantRows) if (jsonString(item, "id") == id) return &item;
        return nullptr;
    };    UserStorage userStorage;
    if (!userStorage.loadUser(rs.getUsers())) {
        int imported = rs.importConfigUsers();
        if (imported > 0) cout << imported << " account(s) from config.json were imported." << endl;
    }
    rs.syncOrderCounter();

    int port = 8080;
    string host = "0.0.0.0", webDir = "../webapp/dist";   // output of: cd webapp && npm run build
    {
        ifstream f("config.json");
        json cfg = json::parse(f, nullptr, false);
        if (cfg.is_object()) {
            if (cfg.contains("port") && cfg["port"].is_number_integer()) port = cfg["port"].get<int>();
            if (cfg.contains("host") && cfg["host"].is_string()) host = cfg["host"].get<string>();
            if (cfg.contains("webapp_dir") && cfg["webapp_dir"].is_string()) webDir = cfg["webapp_dir"].get<string>();
            if (cfg.contains("session_timeout_seconds") && cfg["session_timeout_seconds"].is_number_integer() && cfg["session_timeout_seconds"].get<long long>() > 0) {
                sessionTimeoutSeconds = cfg["session_timeout_seconds"].get<long long>();
            }
        }
    }

    httplib::Server server;
    server.set_payload_max_length(200 *1024 * 1024);
    if (!server.set_mount_point("/app", webDir)) {
        cout << "Error: webapp folder not found: " << webDir << endl;
        cout << "Build the site first:  cd ../webapp && npm install && npm run build" << endl;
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
            res.set_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; img-src 'self' data:; connect-src 'self'");
        }
    });

    // ---------- accounts: same flow and messages as the bank server (signup, then login, then Bearer token) ----------
    server.Post("/auth/signup", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string ip = clientIp(req);
        if (tooMany(signupHits, ip, 3600, 10)) return sendError(res, 429, "Too many sign-ups from this device");
        json body = json::parse(req.body, nullptr, false);
        if (body.is_discarded() || !body.is_object()) return sendError(res, 400, "Bad request");
        for (const char* key : {"national_code", "phone", "password", "full_name"}) {
            if (!body.contains(key) || !body[key].is_string()) return sendError(res, 400, "national_code, phone, password and full_name are required");
        }
        signupHits[ip].push_back(time(nullptr));
        string error;
        if (!rs.SignUp(body["national_code"].get<string>(), body["password"].get<string>(), body["full_name"].get<string>(), body["phone"].get<string>(), error)) {
            if (errorStatus(error) == 409) return sendError(res, 409, error);
            return sendError(res, 422, signUpMessage(error));
        }
        sendOk(res, 201, "User created");
    });

    server.Post("/auth/login", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string ip = clientIp(req);
        if (tooMany(loginFails, ip, 600, 10)) return sendError(res, 429, "Too many failed attempts; try again later");
        json body = json::parse(req.body, nullptr, false);
        if (body.is_discarded() || !body.is_object()) return sendError(res, 400, "Bad request");
        if (!body.contains("username") || !body.contains("password") || !body["username"].is_string() || !body["password"].is_string()) {
            return sendError(res, 400, "username and password are required");
        }
        string username = trimText(body["username"].get<string>()), password = body["password"].get<string>();
        User* u = rs.findLoginUser(username);
        if (u == nullptr) {
            loginFails[ip].push_back(time(nullptr));
            return sendError(res, 404, "User not found");
        }
        if (!u->checkPassWord(password)) {
            loginFails[ip].push_back(time(nullptr));
            return sendError(res, 401, "Wrong password");
        }
        purgeExpiredSessions();
        string token = newSession(u->getUsername());
        sendOk(res, 200, "Login successful", {{"token", token}, {"expires_in", sessionTimeoutSeconds}, {"user", userJson(u)}});
    });

    server.Post("/auth/logout", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string token = getToken(req);
        if (token.empty()) return sendError(res, 401, "Unauthorized");
        auto it = sessions.find(token);
        if (it == sessions.end()) return sendError(res, 401, "Invalid token");
        sessions.erase(it);
        sendOk(res, 200, "Logged out");
    });

    server.Get("/users/me", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        sendOk(res, 200, "", userJson(u));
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
        for (Contract* c : rs.contractsFor(u)) {
            vector<string> ax = c->axes;
            if (ax.empty()) {
                for (const Axis& a : rs.getAxes()) ax.push_back(a.name);
            }
            cs.push_back({{"number", c->number}, {"contractor", c->contractor}, {"consultant", c->consultant}, {"title", c->title}, {"axes", ax}, {"hoza", c->hoza}});
        }
        json admin = nullptr;
        if (u->getRole() == "SUPERVISOR") {
            User* a = rs.adminOf(u);
            if (a) admin = {{"username", a->getUsername()}, {"name", a->getFullName()}};
        }
        json acts = json::array();
        for (const ActivityType& a : rs.getActivityTypes()) acts.push_back({{"name", a.name}, {"include", a.include}});
        sendJson(res, 200, {{"name", u->getFullName()}, {"username", u->getUsername()}, {"role", lowerText(u->getRole())},
                            {"can_report", u->getRole() == "SUPERVISOR"}, {"admin", admin},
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

    server.Post("/api/report/with-attachments", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        if (!req.is_multipart_form_data()) return sendError(res, 400, "Multipart form data required");
        auto payloadFile = req.form.get_file("payload");
        if (payloadFile.content.empty()) return sendError(res, 400, "Report payload is missing");
        json body = json::parse(payloadFile.content, nullptr, false);
        if (body.is_discarded() || !body.is_object()) return sendError(res, 400, "Bad report payload");

        vector<pair<string, httplib::FormData>> uploads;
        size_t totalBytes = 0;
        const set<string> allowed = {".jpg", ".jpeg", ".png", ".webp", ".pdf", ".docx", ".xlsx", ".csv"};
        for (int index = 0; index < 20; index++) {
            string key = "file_" + to_string(index);
            if (!req.form.has_file(key)) continue;
            httplib::FormData file = req.form.get_file(key);
            if (file.content.size() > 20ULL * 1024 * 1024) return sendError(res, 413, "Each attachment must be 20 MB or smaller");
            totalBytes += file.content.size();
            if (totalBytes > 200ULL * 1024 * 1024) return sendError(res, 413, "Attachment limit exceeded");
            string name = file.filename;
            size_t slash = name.find_last_of("/\\");
            if (slash != string::npos) name = name.substr(slash + 1);
            size_t dot = name.find_last_of('.');
            string ext = dot == string::npos ? "" : lowerText(name.substr(dot));
            if (name.empty() || !allowed.count(ext)) return sendError(res, 415, "Unsupported attachment type");
            uploads.push_back({name, file});
        }

        rs.setLoggedIn(u);
        SubmitResult result = rs.SubmitFromJson(body);
        rs.setLoggedIn(nullptr);
        if (!result.ok) {
            int code = result.duplicate ? 409 : (result.forbidden ? 403 : 400);
            return sendJson(res, code, {{"ok", false}, {"sid", nullptr}, {"errors", result.errors}, {"warnings", result.warnings}});
        }

        json metadata = json::array();
        filesystem::path folder = filesystem::path("uploads") / "report_attachments" / to_string(result.sid);
        error_code ec;
        filesystem::create_directories(folder, ec);
        if (ec) return sendError(res, 500, "Could not create attachment folder");
        for (const auto& item : uploads) {
            const string& originalName = item.first;
            const auto& file = item.second;
            size_t dot = originalName.find_last_of('.');
            string ext = dot == string::npos ? "" : lowerText(originalName.substr(dot));
            string id = generateToken();
            string stored = id + ext;
            ofstream output(folder / stored, ios::binary);
            if (!output.is_open()) return sendError(res, 500, "Could not save attachment");
            output.write(file.content.data(), static_cast<streamsize>(file.content.size()));
            output.close();
            if (!output) return sendError(res, 500, "Could not save attachment");
            string mime = file.content_type.empty() ? "application/octet-stream" : file.content_type;
            metadata.push_back({{"id", id}, {"name", originalName}, {"mime", mime},
                                {"size", file.content.size()}, {"uploaded_at", nowString()},
                                {"uploader", u->getFullName()}});
        }
        Report* saved = rs.findReport(result.sid);
        if (saved != nullptr) {
            saved->setAttachments(metadata);
            rs.saveReports();
        }
        sendJson(res, 200, {{"ok", true}, {"sid", result.sid}, {"errors", result.errors}, {"warnings", result.warnings}});
    });

    server.Get("/api/report/attachment", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        if (!req.has_param("id") || !req.has_param("file")) return sendError(res, 400, "Missing attachment id");
        int reportId = 0;
        try { reportId = stoi(req.get_param_value("id")); } catch (...) { return sendError(res, 400, "Invalid report id"); }
        string fileId = req.get_param_value("file");
        if (fileId.empty() || fileId.find_first_not_of("0123456789abcdefABCDEF") != string::npos) return sendError(res, 400, "Invalid attachment id");
        Report* report = rs.findReport(reportId);
        if (report == nullptr || (report->getSender() != u->getUsername() && !rs.isUnderAdmin(*report, u))) return sendError(res, 404, "Attachment not found");
        const json& attachments = report->getHead().value("attachments", json::array());
        for (const auto& attachment : attachments) {
            if (jsonString(attachment, "id") != fileId) continue;
            string name = jsonString(attachment, "name");
            size_t dot = name.find_last_of('.');
            string ext = dot == string::npos ? "" : lowerText(name.substr(dot));
            string stored = fileId + ext;
            string content;
            if (!readFile((filesystem::path("uploads") / "report_attachments" / to_string(reportId) / stored).string(), content))
                return sendError(res, 404, "Attachment not found");
            string mime = jsonString(attachment, "mime");
            res.set_header("Content-Disposition", "attachment; filename=\"attachment\"");
            res.set_header("X-File-Name", name);
            res.set_content(content, mime.empty() ? "application/octet-stream" : mime);
            return;
        }
        sendError(res, 404, "Attachment not found");
    });

    server.Get("/api/reports", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        string scope = req.has_param("scope") ? req.get_param_value("scope") : "mine";
        User* u = authenticate(rs, req, res, scope != "mine");
        if (!u) return;
        json out = json::array();
        if (scope == "pending") {
            for (Report* r : rs.GetPendingReports()) {
                if (rs.isUnderAdmin(*r, u)) out.push_back(reportJson(*r));
            }
        }
        else if (scope == "all") {
            string status = req.has_param("status") ? lowerText(req.get_param_value("status")) : "";
            vector<Report>& all = rs.getReports();
            int count = 0;
            for (int i = (int)all.size() - 1; i >= 0 && count < 300; i--) {
                if (all[i].getStatus() == "SUPERSEDED") continue;
                if (!status.empty() && lowerText(all[i].getStatus()) != status) continue;
                if (!rs.isUnderAdmin(all[i], u)) continue;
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

    // ---------- asphalt consumption analytics: approved activity tons only ----------
    server.Get("/api/analytics/asphalt", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;

        string period = req.has_param("range") ? req.get_param_value("range") : "monthly";
        int bucketCount = 30;
        bool daily = true;
        if (period == "weekly") bucketCount = 7;
        else if (period == "monthly") bucketCount = 30;
        else if (period == "6months") { bucketCount = 6; daily = false; }
        else if (period == "yearly") { bucketCount = 12; daily = false; }
        else return sendError(res, 400, "Invalid analytics range");

        time_t now = time(nullptr);
        tm localNow = *localtime(&now);
        char todayBuffer[11] = {};
        strftime(todayBuffer, sizeof(todayBuffer), "%Y-%m-%d", &localNow);
        string today(todayBuffer);

        vector<string> bucketKeys;
        for (int i = bucketCount - 1; i >= 0; --i) {
            tm cursor = localNow;
            if (daily) cursor.tm_mday -= i;
            else { cursor.tm_mday = 1; cursor.tm_mon -= i; }
            mktime(&cursor);
            char key[11] = {};
            strftime(key, sizeof(key), daily ? "%Y-%m-%d" : "%Y-%m", &cursor);
            bucketKeys.push_back(key);
        }
        string firstDate = daily ? bucketKeys.front() : bucketKeys.front() + "-01";
        map<string, double> seriesTotals;
        for (const string& key : bucketKeys) seriesTotals[key] = 0.0;

        map<string, double> contractTotals, axisTotals;
        map<string, string> contractNames, contractAxes;
        set<string> usedContracts;
        const vector<Report>& all = rs.getReports();
        for (const Report& report : all) {
            bool canViewReport = u->isHost() ||
                (u->getRole() == "APPROVER" && rs.isUnderAdmin(report, u)) ||
                (u->getRole() == "SUPERVISOR" && report.getSender() == u->getUsername());
            if (report.getStatus() != "APPROVED" || !canViewReport) continue;
            const string created = report.getCreatedAt();
            if (created.size() < 10) continue;
            const string date = created.substr(0, 10);
            if (date < firstDate || date > today) continue;
            const string bucket = daily ? date : date.substr(0, 7);
            if (seriesTotals.find(bucket) == seriesTotals.end()) continue;

            Contract* contract = rs.findContract(report.getContract());
            string contractName = contract && !contract->title.empty()
                ? contract->title + " · " + report.getContract()
                : "قرارداد " + report.getContract();
            string axes;
            if (contract) {
                for (size_t i = 0; i < contract->axes.size(); ++i)
                    axes += (i ? "، " : "") + contract->axes[i];
            }
            contractNames[report.getContract()] = contractName;
            contractAxes[report.getContract()] = axes;

            double reportTons = 0.0;
            for (const Activity& activity : report.getActivities()) {
                if (!activity.getTons().has_value()) continue;
                double value = activity.getTons().value();
                if (!isfinite(value) || value <= 0) continue;
                reportTons += value;
                string axis = trimText(activity.getAxis());
                if (!axis.empty()) axisTotals[axis] += value;
            }
            if (reportTons <= 0) continue;
            seriesTotals[bucket] += reportTons;
            contractTotals[report.getContract()] += reportTons;
            usedContracts.insert(report.getContract());
        }

        json series = json::array();
        double totalTons = 0.0;
        for (const string& key : bucketKeys) {
            double value = seriesTotals[key];
            totalTons += value;
            series.push_back({{"label", key}, {"tons", value}});
        }
        json byContract = json::array();
        for (const auto& item : contractTotals) {
            byContract.push_back({{"id", item.first}, {"name", contractNames[item.first]},
                                  {"axis", contractAxes[item.first]}, {"tons", item.second}});
        }
        json byAxis = json::array();
        for (const auto& item : axisTotals)
            byAxis.push_back({{"id", item.first}, {"name", item.first}, {"tons", item.second}});

        sendJson(res, 200, {{"totalTons", totalTons}, {"contractsCount", usedContracts.size()},
                            {"series", series}, {"byContract", byContract}, {"byAxis", byAxis}});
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
        Report* target = rs.findReport(body.value("id", 0));
        if (target != nullptr && !rs.isUnderAdmin(*target, u)) return sendError(res, 403, "Access denied");
        string message;
        bool ok = rs.ReviewReport(body.value("id", 0), action, u->getFullName(), jsonString(body, "reason"), message);
        sendJson(res, ok ? 200 : 400, {{"ok", ok}, {"message", message}});
    });

    // ---------- people: host > admin (senior supervisor) > resident supervisor ----------
    // The host writes down every admin and resident supervisor (phone, national code, who works under whom) and edits them.
    // An admin can only see his own resident supervisors. A host is made from the local console: ./admin -> set_role <username> HOST
    server.Get("/api/users", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res, true);
        if (!u) return;
        json out = json::array();
        for (User* x : rs.getUsers()) {
            if (!u->isHost() && !(x->getRole() == "SUPERVISOR" && x->getAdminUsername() == u->getUsername())) continue;
            json numbers = json::array();
            for (const Contract& c : rs.getContracts()) if (c.supervisorUsername == x->getUsername()) numbers.push_back(c.number);
            json row = {{"username", x->getUsername()}, {"name", x->getFullName()}, {"role", lowerText(x->getRole())}, {"phone", x->getPhone()},
                        {"me", x == u}, {"can_edit", u->isHost() && x != u && !x->isHost()}, {"contracts", numbers}};
            if (u->isHost()) {
                for (const auto& consultant : consultantRows) {
                    if (jsonString(consultant, "supervisor_username") == x->getUsername()) {
                        row["consultant_id"] = jsonString(consultant, "id");
                        row["consultant_name"] = jsonString(consultant, "name");
                        break;
                    }
                }
                User* a = rs.findUser(x->getAdminUsername());
                row["national_code"] = x->getNationalCode();
                row["note"] = x->getNote();
                row["admin"] = x->getRole() == "SUPERVISOR" ? x->getAdminUsername() : "";
                row["admin_name"] = (a && x->getRole() == "SUPERVISOR") ? a->getFullName() : "";
            }
            out.push_back(row);
        }
        sendJson(res, 200, out);
    });

    server.Post("/api/users/create", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        json body = parseBody(req);
        string role = jsonString(body, "role") == "approver" ? "APPROVER" : (jsonString(body, "role") == "supervisor" ? "SUPERVISOR" : "");
        string error;
        string code = rs.normalizeNationalCode(jsonString(body, "national_code"));
        if (code.empty()) return sendError(res, 422, "Invalid national code");
        if (!rs.CreateUser(code, jsonString(body, "password"), jsonString(body, "full_name"), role, jsonString(body, "phone"),
                           code, jsonString(body, "note"), jsonString(body, "admin"), error)) {
            return sendError(res, errorStatus(error), error);
        }
        sendOk(res, 201, "User created");
    });

    server.Post("/api/users/update", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        json body = parseBody(req);
        User* target = rs.findUser(jsonString(body, "username"));
        if (target == nullptr) return sendError(res, 404, "User not found");
        if (target == me) return sendError(res, 400, "You cannot edit your own account here");
        map<string, string> changes;
        for (const char* key : {"full_name", "phone", "national_code", "note", "admin", "password"}) {
            if (body.contains(key) && body[key].is_string()) changes[key] = body[key].get<string>();
        }
        if (body.contains("role")) {
            string r = jsonString(body, "role");
            if (r == "approver") changes["role"] = "APPROVER";
            else if (r == "supervisor") changes["role"] = "SUPERVISOR";
            else return sendError(res, 400, "Role must be supervisor or approver");
        }
        string error;
        int unassigned = 0;
        if (!rs.UpdateUser(target, changes, error, unassigned)) return sendError(res, errorStatus(error), error);
        if (changes.count("password")) dropSessions(target->getUsername());
        sendOk(res, 200, "User updated", {{"unassigned", unassigned}});
    });

    // ---------- consultants: persistent directory managed by the host ----------
    server.Get("/api/consultants", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        sendJson(res, 200, consultantRows);
    });

    server.Post("/api/consultants", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        json body = parseBody(req);
        string name = trimText(jsonString(body, "name"));
        string nationalId = trimText(jsonString(body, "national_id"));
        string manager = trimText(jsonString(body, "manager"));
        string phone = trimText(jsonString(body, "phone"));
        string field = trimText(jsonString(body, "field"));
        string supervisor = trimText(jsonString(body, "supervisor_username"));
        if (name.empty() || name.length() > 150) return sendError(res, 422, "Consultant name is required (up to 150 characters)");
        if (nationalId.length() > 20 || manager.length() > 100 || phone.length() > 30 || field.length() > 100)
            return sendError(res, 422, "Consultant details are too long");
        if (!supervisor.empty()) {
            User* resident = rs.findUser(supervisor);
            if (!resident || resident->getRole() != "SUPERVISOR") return sendError(res, 422, "Resident supervisor not found");
        }
        json* existing = nullptr;
        string key = lowerText(name);
        for (auto& item : consultantRows) if (lowerText(trimText(jsonString(item, "name"))) == key) { existing = &item; break; }
        if (existing) {
            if (!nationalId.empty()) (*existing)["national_id"] = nationalId;
            if (!manager.empty()) (*existing)["manager"] = manager;
            if (!phone.empty()) (*existing)["phone"] = phone;
            if (!field.empty()) (*existing)["field"] = field;
            if (!supervisor.empty()) (*existing)["supervisor_username"] = supervisor;
            if (!saveConsultants()) return sendError(res, 500, "Could not save consultant");
            sendJson(res, 200, *existing);
            return;
        }
        json created = {{ "id", generateToken() }, { "name", name }, { "national_id", nationalId }, { "manager", manager }, { "phone", phone }, { "field", field }, { "supervisor_username", supervisor }};
        consultantRows.push_back(created);
        if (!saveConsultants()) { consultantRows.erase(consultantRows.end() - 1); return sendError(res, 500, "Could not save consultant"); }
        sendJson(res, 201, created);
    });

    server.Post("/api/consultants/assign", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        json body = parseBody(req);
        string supervisor = trimText(jsonString(body, "supervisor_username"));
        string id = trimText(jsonString(body, "consultant_id"));
        User* resident = rs.findUser(supervisor);
        if (!resident || resident->getRole() != "SUPERVISOR") return sendError(res, 422, "Resident supervisor not found");
        if (!id.empty() && !consultantById(id)) return sendError(res, 404, "Consultant not found");
        for (auto& item : consultantRows) if (jsonString(item, "supervisor_username") == supervisor) item["supervisor_username"] = "";
        if (!id.empty()) (*consultantById(id))["supervisor_username"] = supervisor;
        if (!saveConsultants()) return sendError(res, 500, "Could not save consultant assignment");
        sendOk(res, 200, "Consultant assignment updated");
    });

    // ---------- contracts: written by the host; each one names its resident supervisor ----------
    server.Get("/api/contracts", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res);
        if (!u) return;
        json out = json::array();
        for (Contract* c : rs.contractsFor(u)) out.push_back(contractJson(rs, *c, u));
        sendJson(res, 200, out);
    });

    auto saveContract = [&](bool create) {
        return [&, create](const httplib::Request& req, httplib::Response& res) {
            lock_guard<mutex> lock(appMutex);
            User* me = authenticate(rs, req, res, true, true);
            if (!me) return;
            json body = parseBody(req);
            Contract c;
            c.number = jsonString(body, "number");
            c.date = jsonString(body, "date");
            c.title = jsonString(body, "title");
            c.axes = body.contains("axes") ? axesFrom(body["axes"]) : vector<string>();
            if (body.contains("total_asphalt_tons") && body["total_asphalt_tons"].is_number()) c.totalAsphaltTons = body["total_asphalt_tons"].get<double>();
            else if (body.contains("total_asphalt_tons") && body["total_asphalt_tons"].is_string()) { try { c.totalAsphaltTons = stod(body["total_asphalt_tons"].get<string>()); } catch (...) { c.totalAsphaltTons = 0.0; } }
            c.contractor = jsonString(body, "contractor");
            c.consultantId = trimText(jsonString(body, "consultant_id"));
            c.consultant = jsonString(body, "consultant");
            if (!c.consultantId.empty()) {
                json* selected = consultantById(c.consultantId);
                if (!selected) return sendError(res, 422, "Consultant not found");
                c.consultant = jsonString(*selected, "name");
            } else {
                // Preserve legacy consultant text on older contracts and resolve it when possible.
                string legacyName = trimText(c.consultant);
                for (const auto& item : consultantRows) {
                    if (lowerText(trimText(jsonString(item, "name"))) == lowerText(legacyName)) {
                        c.consultantId = jsonString(item, "id");
                        c.consultant = jsonString(item, "name");
                        break;
                    }
                }
            }
            c.hoza = jsonString(body, "hoza");
            c.supervisorUsername = jsonString(body, "supervisor");
            string error;
            if (!rs.SaveContract(c, create, error)) return sendError(res, errorStatus(error), error);
            sendOk(res, create ? 201 : 200, create ? "Contract created" : "Contract updated");
        };
    // Import consultant names already present in contracts so existing data remains selectable.
    bool importedConsultants = false;
    for (const Contract& contract : rs.getContracts()) {
        string name = trimText(contract.consultant);
        if (name.empty()) continue;
        bool exists = false;
        for (const auto& item : consultantRows) if (lowerText(trimText(jsonString(item, "name"))) == lowerText(name)) { exists = true; break; }
        if (!exists) {
            consultantRows.push_back({{"id", generateToken()}, {"name", name}, {"national_id", ""}, {"manager", ""}, {"phone", ""}, {"field", ""}, {"supervisor_username", ""}});
            importedConsultants = true;
        }
    }
    if (importedConsultants) saveConsultants();
    };
    server.Post("/api/contracts/create", saveContract(true));
    server.Post("/api/contracts/update", saveContract(false));

    server.Post("/api/contracts/delete", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* me = authenticate(rs, req, res, true, true);
        if (!me) return;
        json body = parseBody(req);
        string error;
        if (!rs.DeleteContract(removeSpaces(normalizeText(jsonString(body, "number"))), error)) return sendError(res, errorStatus(error), error);
        sendOk(res, 200, "Contract deleted");
    });

    // Excel (or CSV) of all reports in one file. The host gets every report; a senior supervisor only those of his own resident supervisors.
    server.Get("/api/export", [&](const httplib::Request& req, httplib::Response& res) {
        lock_guard<mutex> lock(appMutex);
        User* u = authenticate(rs, req, res, true);
        if (!u) return;
        string format = req.has_param("format") ? req.get_param_value("format") : "xlsx";
        vector<XlsxSheet> sheets = rs.exportSheets(u);
        string today = nowString().substr(0, 10);
        if (format == "csv") {
            string csv = "\xEF\xBB\xBF";
            const XlsxSheet& sheet = sheets[0];
            for (size_t k = 0; k < sheet.headers.size(); k++) csv += (k ? "," : "") + csvCell(sheet.headers[k]);
            csv += "\n";
            for (const auto& row : sheet.rows) {
                for (size_t k = 0; k < sheet.headers.size(); k++) {
                    string cell;
                    if (k < row.size() && row[k].kind == 1) cell = row[k].text;
                    else if (k < row.size() && row[k].kind == 2) cell = fmtNum(row[k].number);
                    csv += (k ? "," : "") + csvCell(cell);
                }
                csv += "\n";
            }
            res.set_header("Content-Disposition", "attachment; filename=\"reports-" + today + ".csv\"");
            res.set_content(csv, "text/csv; charset=utf-8");
            return;
        }
        res.set_header("Content-Disposition", "attachment; filename=\"reports-" + today + ".xlsx\"");
        res.set_content(buildXlsx(sheets), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    });

    int hosts = 0;
    for (User* x : rs.getUsers()) if (x->isHost()) hosts++;
    if (hosts == 0) {
        cout << "No host account yet: sign up on the site, then run ./admin and type: set_role <your-username> HOST" << endl;
    }
    cout << "Server running on http://" << host << ":" << port << "/app/" << endl;
    if (!server.listen(host, port)) {
        cout << "Error: could not listen on " << host << ":" << port << " (port in use?)" << endl;
        return 1;
    }
    return 0;
}
