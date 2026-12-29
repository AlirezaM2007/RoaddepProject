#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <set>
#include <optional>
#include <regex>
#include <fstream>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <cctype>
#include <limits>
#include <filesystem>
#include "json.hpp"
#include "picosha2.h"
#include "xlsx.h"
using namespace std;
using json = nlohmann::json;

typedef map<string, string> FieldMap;   // field name -> text (missing key means "not written")

string sha256(const string& input){
    return picosha2::hash256_hex_string(input);
}
string nowString(){
    time_t t = time(nullptr);
    tm* lt = localtime(&t);
    char buf[20];
    strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M", lt);
    return string(buf);
}

// ---------- UTF-8 / text helpers (parser.py) ----------
vector<unsigned int> decodeUtf8(const string& s){
    vector<unsigned int> out;
    size_t i = 0;
    while(i < s.size()){
        unsigned char c = s[i];
        unsigned int cp = 0;
        int extra = 0;
        if(c < 0x80){ cp = c; }
        else if((c >> 5) == 0x6){ cp = c & 0x1F; extra = 1; }
        else if((c >> 4) == 0xE){ cp = c & 0x0F; extra = 2; }
        else if((c >> 3) == 0x1E){ cp = c & 0x07; extra = 3; }
        else{
            out.push_back(0xFFFD);
            i++;
            continue;
        }
        bool ok = (i + extra < s.size());
        for(int k = 1; ok && k <= extra; k++){
            unsigned char cc = s[i + k];
            if((cc >> 6) != 0x2) ok = false;
            else cp = (cp << 6) | (cc & 0x3F);
        }
        if(!ok){
            out.push_back(0xFFFD);
            i++;
            continue;
        }
        out.push_back(cp);
        i += extra + 1;
    }
    return out;
}
void appendUtf8(string& out, unsigned int cp){
    if(cp < 0x80){
        out += static_cast<char>(cp);
    }
    else if(cp < 0x800){
        out += static_cast<char>(0xC0 | (cp >> 6));
        out += static_cast<char>(0x80 | (cp & 0x3F));
    }
    else if(cp < 0x10000){
        out += static_cast<char>(0xE0 | (cp >> 12));
        out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
        out += static_cast<char>(0x80 | (cp & 0x3F));
    }
    else{
        out += static_cast<char>(0xF0 | (cp >> 18));
        out += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
        out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
        out += static_cast<char>(0x80 | (cp & 0x3F));
    }
}
string encodeUtf8(const vector<unsigned int>& cps){
    string out;
    for(size_t i = 0; i < cps.size(); i++){
        appendUtf8(out, cps[i]);
    }
    return out;
}
bool isSpaceCp(unsigned int c){
    return (c >= 0x09 && c <= 0x0D) || (c >= 0x1C && c <= 0x20) || c == 0x85 || c == 0xA0 ||
           c == 0x1680 || (c >= 0x2000 && c <= 0x200A) || c == 0x2028 || c == 0x2029 ||
           c == 0x202F || c == 0x205F || c == 0x3000;
}
// letters and digits only (Latin, Persian/Arabic, Greek, Cyrillic). Marks, punctuation, ZWNJ, emoji are not "word" characters.
bool isWordCp(unsigned int c){
    if(c >= '0' && c <= '9') return true;
    if((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) return true;
    if(c >= 0xC0 && c <= 0x24F && c != 0xD7 && c != 0xF7) return true;
    if(c >= 0x370 && c <= 0x52F) return true;
    if(c >= 0x621 && c <= 0x64A) return true;
    if(c >= 0x660 && c <= 0x669) return true;
    if(c == 0x66E || c == 0x66F) return true;
    if(c >= 0x671 && c <= 0x6D3) return true;
    if(c == 0x6D5) return true;
    if(c >= 0x6F0 && c <= 0x6FC) return true;
    if(c == 0x6FF) return true;
    return false;
}
string trimText(const string& input){
    vector<unsigned int> cps = decodeUtf8(input);
    size_t a = 0, b = cps.size();
    while(a < b && isSpaceCp(cps[a])) a++;
    while(b > a && isSpaceCp(cps[b - 1])) b--;
    return encodeUtf8(vector<unsigned int>(cps.begin() + a, cps.begin() + b));
}
// Persian/Arabic digits -> English digits, Arabic yeh/kaf -> Persian, decimal separator -> '.'
string normalizeText(const string& input){
    vector<unsigned int> cps = decodeUtf8(input);
    for(size_t i = 0; i < cps.size(); i++){
        unsigned int c = cps[i];
        if(c >= 0x06F0 && c <= 0x06F9) c = '0' + (c - 0x06F0);
        else if(c >= 0x0660 && c <= 0x0669) c = '0' + (c - 0x0660);
        else if(c == 0x064A) c = 0x06CC;
        else if(c == 0x0643) c = 0x06A9;
        else if(c == 0x066B) c = '.';
        else if(c == 0xFF1A) c = ':';
        cps[i] = c;
    }
    return trimText(encodeUtf8(cps));
}
// key used to compare names: only letters and digits are kept
string makeKey(const string& input){
    vector<unsigned int> cps = decodeUtf8(normalizeText(input));
    vector<unsigned int> kept;
    for(size_t i = 0; i < cps.size(); i++){
        if(isWordCp(cps[i])) kept.push_back(cps[i]);
    }
    return encodeUtf8(kept);
}
bool startsWith(const string& s, const string& p){
    return s.size() >= p.size() && s.compare(0, p.size(), p) == 0;
}
string removeSpaces(string s){
    s.erase(remove(s.begin(), s.end(), ' '), s.end());
    return s;
}
string getField(const FieldMap& m, const string& key){
    FieldMap::const_iterator it = m.find(key);
    if(it == m.end()) return "";
    return it->second;
}
string fmtG(double v){
    char buf[64];
    snprintf(buf, sizeof(buf), "%g", v);
    return string(buf);
}
string fmtF(double v, int digits){
    char buf[64];
    snprintf(buf, sizeof(buf), "%.*f", digits, v);
    return string(buf);
}
string fmtNum(double v){
    if(fabs(v - nearbyint(v)) < 1e-9) return fmtF(v, 0);
    char buf[64];
    snprintf(buf, sizeof(buf), "%.10g", v);
    return string(buf);
}
bool truthy(const optional<double>& v){
    return v.has_value() && *v != 0.0;
}
double valueOr0(const optional<double>& v){
    return v.has_value() ? *v : 0.0;
}
string jsonString(const json& item, const string& key){
    if(!item.is_object() || !item.contains(key) || item[key].is_null()) return "";
    if(item[key].is_string()) return item[key].get<string>();
    return item[key].dump();
}
string jsonText(const json& v){
    if(v.is_null()) return "";
    if(v.is_string()) return v.get<string>();
    return v.dump();
}
optional<double> jsonNumber(const json& item, const string& key){
    if(!item.is_object() || !item.contains(key) || !item[key].is_number()) return nullopt;
    return item[key].get<double>();
}
json numberOrNull(const optional<double>& v){
    if(v.has_value()) return json(*v);
    return json(nullptr);
}
json textOrNull(const string& s){
    if(s.empty()) return json(nullptr);
    return json(s);
}
// cells that start with = + - @ could be taken as formulas by Excel, so a space is put in front
string safeCell(const string& s){
    if(!s.empty() && (s[0] == '=' || s[0] == '+' || s[0] == '-' || s[0] == '@')) return " " + s;
    return s;
}
string statusFa(const string& s){
    if(s == "PENDING") return "در انتظار تأیید";
    if(s == "APPROVED") return "تأیید شده";
    if(s == "REJECTED") return "نیازمند اصلاح";
    if(s == "CANCELLED") return "لغو شده";
    if(s == "SUPERSEDED") return "جایگزین شده";
    return s;
}

// ---------- number parsing (12+500 -> 12.5) ----------
struct NumberResult{
    int state;      // 0 = empty, 1 = number, 2 = not a number
    double value;
    string warn;
    NumberResult():state(0),value(0.0),warn(""){}
};
NumberResult parseNumber(const string& v){
    NumberResult r;
    if(normalizeText(v).empty()){
        return r;
    }
    string t = normalizeText(v);
    t.erase(remove(t.begin(), t.end(), ','), t.end());
    static const regex plusForm("^(\\d+)\\s*\\+\\s*(\\d{1,3})$");
    static const regex numberForm("-?\\d+(?:\\.\\d+)?");
    static const regex wholeForm("^\\s*-?\\d+(?:\\.\\d+)?\\s*$");
    smatch m;
    try{
        if(regex_match(t, m, plusForm)){
            r.state = 1;
            r.value = (double)stoll(m[1].str()) + (double)stoll(m[2].str()) / 1000.0;
            return r;
        }
        string t2 = t;
        for(size_t i = 1; i + 1 < t.size(); i++){
            if(t[i] == '/' && isdigit((unsigned char)t[i - 1]) && isdigit((unsigned char)t[i + 1])){
                t2[i] = '.';
            }
        }
        if(!regex_search(t2, m, numberForm)){
            r.state = 2;
            return r;
        }
        r.value = stod(m[0].str());
        r.state = 1;
        if(!regex_match(t2, wholeForm)){
            r.warn = "متن یا واحد اضافه کنار عدد";
        }
    }
    catch(...){
        r.state = 2;
    }
    return r;
}

// ---------- report message parser ----------
struct KeyTable{
    string field;
    vector<string> prefixes;
};
const vector<KeyTable> HEADER_KEYS = {
    {"date", {"تاریخ"}}, {"day", {"روز"}}, {"contract", {"شمارهقرارداد", "قرارداد"}}, {"title", {"عنوانپروژه"}},
    {"contractor", {"پیمانکار"}}, {"consultant", {"مشاور"}}, {"supervisor", {"ناظرمقیم", "ناظر"}},
    {"hours", {"ساعتکار"}}, {"weather", {"وضعیتکارگاه"}}, {"temp", {"دما"}}, {"progress", {"پیشرفتفیزیکی", "پیشرفت"}},
    {"machines", {"ماشینآلات", "ماشین"}}, {"workers", {"نیرویانسانی", "نیرو"}}, {"materials", {"مصالح"}},
    {"safety", {"ایمنی"}}, {"events", {"رویدادها", "رویداد"}}
};
const vector<KeyTable> BLOCK_KEYS = {
    {"type", {"نوع"}}, {"axis", {"محور"}}, {"km_start", {"کیلومترشروع", "کیلومتراژشروع", "کمشروع"}},
    {"km_end", {"کیلومترپایان", "کیلومتراژپایان", "کمپایان"}}, {"side", {"سمت", "باند"}}, {"line", {"خط"}},
    {"length", {"طول"}}, {"width", {"عرض"}}, {"area", {"سطح", "مساحت"}}, {"tons", {"آسفالت", "وزن", "تن"}},
    {"notes", {"توضیح", "توضیحات"}}
};
const char* NUMERIC_FIELDS[6] = {"km_start", "km_end", "length", "width", "area", "tons"};
const string NO_WORK = "بدون اجرا";

string matchField(const vector<KeyTable>& table, const string& kk){
    string bestField = "";
    size_t bestLen = 0;
    bool found = false;
    for(size_t i = 0; i < table.size(); i++){
        for(size_t j = 0; j < table[i].prefixes.size(); j++){
            const string& p = table[i].prefixes[j];
            if(startsWith(kk, p) && (!found || p.size() > bestLen)){
                bestField = table[i].field;
                bestLen = p.size();
                found = true;
            }
        }
    }
    return bestField;
}
string stripChars(const string& s, const set<unsigned int>& chars, bool left, bool right){
    vector<unsigned int> cps = decodeUtf8(s);
    size_t a = 0, b = cps.size();
    while(left && a < b && chars.count(cps[a])) a++;
    while(right && b > a && chars.count(cps[b - 1])) b--;
    return encodeUtf8(vector<unsigned int>(cps.begin() + a, cps.begin() + b));
}
void parseMessage(const string& text, FieldMap& head, vector<FieldMap>& blocks){
    head.clear();
    blocks.clear();
    string fixed = text;
    string unified;
    for(size_t i = 0; i < fixed.size(); i++){
        if(fixed[i] == '\r'){
            unified += '\n';
            if(i + 1 < fixed.size() && fixed[i + 1] == '\n') i++;
        }
        else unified += fixed[i];
    }
    int cur = -1;
    char lastKind = 0;
    string lastField = "";
    stringstream ss(unified);
    string raw;
    while(getline(ss, raw)){
        string line = normalizeText(raw);
        if(line.empty()) continue;
        size_t colon = line.find(':');
        string kk0 = (colon != string::npos) ? makeKey(line.substr(0, colon)) : makeKey(line);
        if(colon == string::npos && startsWith(kk0, "فعالیت")){
            blocks.push_back(FieldMap());
            cur = (int)blocks.size() - 1;
            lastKind = 0;
            continue;
        }
        if(colon != string::npos){
            string key = line.substr(0, colon);
            string val = trimText(line.substr(colon + 1));
            string kk = makeKey(key);
            if(cur != -1){
                string f = matchField(BLOCK_KEYS, kk);
                if(!f.empty()){
                    if(val.empty()) blocks[cur].erase(f);
                    else blocks[cur][f] = val;
                    lastKind = 'b';
                    lastField = f;
                    continue;
                }
            }
            string f = matchField(HEADER_KEYS, kk);
            if(!f.empty()){
                cur = -1;
                if(val.empty()) head.erase(f);
                else head[f] = val;
                lastKind = 'h';
                lastField = f;
                continue;
            }
        }
        if(lastKind != 0 && colon == string::npos){   // continuation of a multi-line value
            FieldMap& target = (lastKind == 'b') ? blocks[cur] : head;
            string prev = getField(target, lastField);
            string add = stripChars(line, {'-', 0x2022, ' '}, true, false);
            string joined = stripChars(prev + "؛ " + add, {0x061B, ' '}, true, true);
            target[lastField] = joined;
        }
    }
    vector<FieldMap> kept;
    for(size_t i = 0; i < blocks.size(); i++){
        bool any = false;
        for(FieldMap::iterator it = blocks[i].begin(); it != blocks[i].end(); ++it){
            if(!it->second.empty()) any = true;
        }
        if(any) kept.push_back(blocks[i]);
    }
    blocks = kept;
}

// ---------- file helpers ----------
bool writeJsonFile(const string& path, const json& data){
    string tmp = path + ".tmp";
    ofstream out(tmp);
    if(!out.is_open()){
        return false;
    }
    out << data.dump(4, ' ', false, json::error_handler_t::replace) << endl;
    bool good = out.good();
    out.close();
    if(!good){
        return false;
    }
    error_code ec;
    filesystem::rename(tmp, path, ec);
    return !ec;
}
void backupCorruptFile(const string& path){
    error_code ec;
    filesystem::copy_file(path, path + ".corrupt", filesystem::copy_options::overwrite_existing, ec);
    cout << "Error: " << path << " is damaged. A copy was saved as " << path << ".corrupt" << endl;
}

// ---------- activity (one block "📍 فعالیت") ----------
class Activity{
    private:
        string type;
        string axis;
        string county;
        string side;
        string line;
        string notes;
        optional<double> kmStart;
        optional<double> kmEnd;
        optional<double> length;
        optional<double> width;
        optional<double> area;
        optional<double> tons;
        friend class ReportSystem;
        friend class ReportStorage;
    public:
        Activity():type(""),axis(""),county(""),side(""),line(""),notes(""){}
        string getType() const {return type;}
        string getAxis() const {return axis;}
        string getCounty() const {return county;}
        string getSide() const {return side;}
        string getLine() const {return line;}
        string getNotes() const {return notes;}
        optional<double> getKmStart() const {return kmStart;}
        optional<double> getKmEnd() const {return kmEnd;}
        optional<double> getLength() const {return length;}
        optional<double> getWidth() const {return width;}
        optional<double> getArea() const {return area;}
        optional<double> getTons() const {return tons;}
        bool isNoWork() const {return type == NO_WORK;}
};

// ---------- report (one daily report of one supervisor) ----------
class Report{
    private:
        int reportId;
        string date;
        string contract;
        string supervisor;
        string rawText;
        json head;
        string status;
        string sender;
        string chatId;
        string reviewer;
        string reviewedAt;
        string rejectReason;
        string createdAt;
        vector<Activity> activities;
        friend class ReportSystem;
        friend class ReportStorage;
    public:
        Report():reportId(0),date(""),contract(""),supervisor(""),rawText(""),status("PENDING"),sender(""),chatId(""),
                 reviewer(""),reviewedAt(""),rejectReason(""),createdAt(""){
            head = json::object();
        }
        int getReportId() const {return reportId;}
        string getDate() const {return date;}
        string getContract() const {return contract;}
        string getSupervisor() const {return supervisor;}
        string getRawText() const {return rawText;}
        string getStatus() const {return status;}
        string getSender() const {return sender;}
        string getChatId() const {return chatId;}
        string getReviewer() const {return reviewer;}
        string getReviewedAt() const {return reviewedAt;}
        string getRejectReason() const {return rejectReason;}
        string getCreatedAt() const {return createdAt;}
        const vector<Activity>& getActivities() const {return activities;}
        const json& getHead() const {return head;}
        void setAttachments(const json& value){ head["attachments"] = value.is_array() ? value : json::array(); }
        void setStatus(string s){status = s;}
};
class ReportStorage{
    private:
        string filename;
    public:
        ReportStorage():filename("reports.json"){}
        void saveReports(vector<Report>& reports, int lastReportId);
        bool loadReports(vector<Report>& reports, int& lastReportId);
};
void ReportStorage::saveReports(vector<Report>& reports, int lastReportId){
    json data;
    json reportsJson = json::array();
    for(int i=0;i<reports.size();i++){
        json rep;
        rep["ReportID"] = reports[i].reportId;
        rep["Date"] = reports[i].date;
        rep["Contract"] = reports[i].contract;
        rep["Supervisor"] = reports[i].supervisor;
        rep["RawText"] = reports[i].rawText;
        rep["Head"] = reports[i].head;
        rep["Status"] = reports[i].status;
        rep["Sender"] = reports[i].sender;
        rep["ChatID"] = reports[i].chatId;
        rep["Reviewer"] = reports[i].reviewer;
        rep["ReviewedAt"] = reports[i].reviewedAt;
        rep["RejectReason"] = reports[i].rejectReason;
        rep["CreatedAt"] = reports[i].createdAt;
        json actsJson = json::array();
        for(int j=0;j<reports[i].activities.size();j++){
            Activity& a = reports[i].activities[j];
            json act;
            act["Type"] = a.type;
            act["Axis"] = a.axis;
            act["County"] = a.county;
            act["Side"] = a.side;
            act["Line"] = a.line;
            act["KmStart"] = numberOrNull(a.kmStart);
            act["KmEnd"] = numberOrNull(a.kmEnd);
            act["Length"] = numberOrNull(a.length);
            act["Width"] = numberOrNull(a.width);
            act["Area"] = numberOrNull(a.area);
            act["Tons"] = numberOrNull(a.tons);
            act["Notes"] = a.notes;
            actsJson.push_back(act);
        }
        rep["Activities"] = actsJson;
        reportsJson.push_back(rep);
    }
    data["Reports"] = reportsJson;
    data["lastReportId"] = lastReportId;
    if(!writeJsonFile(filename, data)){
        cout << "Error: could not write " << filename << endl;
    }
}
bool ReportStorage::loadReports(vector<Report>& reports, int& lastReportId){
    ifstream file(filename);
    if(!file.is_open()){
        return false;
    }
    try{
        json data;
        file>>data;
        file.close();
        reports.clear();
        if(data.contains("Reports")){
            for(const auto& item:data["Reports"]){
                Report r;
                r.reportId = item.value("ReportID", 0);
                r.date = jsonString(item, "Date");
                r.contract = jsonString(item, "Contract");
                r.supervisor = jsonString(item, "Supervisor");
                r.rawText = jsonString(item, "RawText");
                if(item.contains("Head") && item["Head"].is_object()){
                    r.head = item["Head"];
                }
                r.status = jsonString(item, "Status");
                r.sender = jsonString(item, "Sender");
                r.chatId = jsonString(item, "ChatID");
                r.reviewer = jsonString(item, "Reviewer");
                r.reviewedAt = jsonString(item, "ReviewedAt");
                r.rejectReason = jsonString(item, "RejectReason");
                r.createdAt = jsonString(item, "CreatedAt");
                if(item.contains("Activities")){
                    for(const auto& ai:item["Activities"]){
                        Activity a;
                        a.type = jsonString(ai, "Type");
                        a.axis = jsonString(ai, "Axis");
                        a.county = jsonString(ai, "County");
                        a.side = jsonString(ai, "Side");
                        a.line = jsonString(ai, "Line");
                        a.kmStart = jsonNumber(ai, "KmStart");
                        a.kmEnd = jsonNumber(ai, "KmEnd");
                        a.length = jsonNumber(ai, "Length");
                        a.width = jsonNumber(ai, "Width");
                        a.area = jsonNumber(ai, "Area");
                        a.tons = jsonNumber(ai, "Tons");
                        a.notes = jsonString(ai, "Notes");
                        r.activities.push_back(a);
                    }
                }
                reports.push_back(r);
            }
        }
        if(data.contains("lastReportId")){
            lastReportId = data["lastReportId"];
        }
        return true;
    }
    catch(...){
        file.close();
        backupCorruptFile(filename);
        return false;
    }
}

// ---------- users (accounts) ----------
class User{
    private:
        string username;
        string hashPassword;
        string fullName;
        string role;                 // SUPERVISOR (user), APPROVER (admin) or HOST (owner, can make admins)
        vector<string> contracts;    // old field, not used any more: a contract now names its own resident supervisor
        string phone;
        string nationalCode;
        string adminUsername;        // for a resident supervisor: the senior supervisor (admin) he works under
        string note;
        int order;
    public:
        User():username(""),hashPassword(""),fullName(""),role("SUPERVISOR"),order(0){}
        User(string name, string password, string full, int o)
            :username(name),hashPassword(sha256(password)),fullName(full),role("SUPERVISOR"),order(o){}
        User(string name, string hashpassword, string full, string r, vector<string> c, int o)
            :username(name),hashPassword(hashpassword),fullName(full),role(r),contracts(c),order(o){}
        string getUsername() const {return username;}
        string getHashPassword() const {return hashPassword;}
        string getFullName() const {return fullName;}
        string getRole() const {return role;}
        vector<string> getContracts() const {return contracts;}
        int getOrder() const {return order;}
        void setRole(string r){role = r;}
        void setContracts(vector<string> c){contracts = c;}
        void setFullName(string n){fullName = n;}
        void setHashPassword(string h){hashPassword = h;}
        string getPhone() const {return phone;}
        string getNationalCode() const {return nationalCode;}
        string getAdminUsername() const {return adminUsername;}
        string getNote() const {return note;}
        void setPhone(string p){phone = p;}
        void setNationalCode(string n){nationalCode = n;}
        void setAdminUsername(string a){adminUsername = a;}
        void setNote(string n){note = n;}
        bool checkPassWord(string password){return hashPassword == sha256(password);}
        bool isApprover() const {return role == "APPROVER" || role == "HOST";}   // has admin powers
        bool isHost() const {return role == "HOST";}
        int getRank() const {return role == "HOST" ? 2 : (role == "APPROVER" ? 1 : 0);}
};
class UserStorage{
    private:
        string filename;
    public:
        UserStorage():filename("users.json"){}
        void saveUser(vector<User*>& myVec);
        bool loadUser(vector<User*>& myVec);
};
void UserStorage::saveUser(vector<User*>& myVec){
    json data;
    json usersJson = json::array();
    for(int i=0;i<myVec.size();i++){
        json usr;
        usr["UserName"] = myVec[i]->getUsername();
        usr["HashPassWord"] = myVec[i]->getHashPassword();
        usr["FullName"] = myVec[i]->getFullName();
        usr["Role"] = myVec[i]->getRole();
        usr["Order"] = myVec[i]->getOrder();
        json contractArray = json::array();
        vector<string> cs = myVec[i]->getContracts();
        for(int j=0;j<cs.size();j++){
            contractArray.push_back(cs[j]);
        }
        usr["Contracts"] = contractArray;
        usr["Phone"] = myVec[i]->getPhone();
        usr["NationalCode"] = myVec[i]->getNationalCode();
        usr["Admin"] = myVec[i]->getAdminUsername();
        usr["Note"] = myVec[i]->getNote();
        usersJson.push_back(usr);
    }
    data["Users"] = usersJson;
    if(!writeJsonFile(filename, data)){
        cout << "Error: could not write " << filename << endl;
    }
}
bool UserStorage::loadUser(vector<User*>& myVec){
    ifstream file(filename);
    if(!file.is_open()){
        return false;
    }
    try{
        json data;
        file>>data;
        file.close();
        for(int i=0;i<myVec.size();i++){
            delete myVec[i];
        }
        myVec.clear();
        if(data.contains("Users")){
            for(const auto& item:data["Users"]){
                vector<string> cs;
                if(item.contains("Contracts") && item["Contracts"].is_array()){
                    for(const auto& c:item["Contracts"]){
                        cs.push_back(jsonText(c));
                    }
                }
                int ord = 0;
                if(item.contains("Order")){
                    ord = item["Order"];
                }
                string role = jsonString(item, "Role");
                if(role != "APPROVER" && role != "HOST"){
                    role = "SUPERVISOR";
                }
                User* u = new User(jsonString(item, "UserName"), jsonString(item, "HashPassWord"), jsonString(item, "FullName"), role, cs, ord);
                u->setPhone(jsonString(item, "Phone"));
                u->setNationalCode(jsonString(item, "NationalCode"));
                u->setAdminUsername(jsonString(item, "Admin"));
                u->setNote(jsonString(item, "Note"));
                myVec.push_back(u);
            }
        }
        return true;
    }
    catch(...){
        file.close();
        backupCorruptFile(filename);
        return false;
    }
}

// ---------- office settings (config.json) ----------
struct Contract{
    string number;
    string date;
    string contractor;
    string consultant;
    string consultantId;
    string supervisor;           // old text field (from config.json); the account below is what counts now
    string hoza;
    string title;                // kind of contract, e.g. اجرای لکه‌گیری و روکش آسفالت
    vector<string> axes;
    double totalAsphaltTons = 0.0;
    string supervisorUsername;   // the resident supervisor (account) this contract belongs to
};
// contracts.json: the contracts the host entered in the site
class ContractStorage{
    private:
        string filename;
    public:
        ContractStorage():filename("contracts.json"){}
        void saveContracts(const vector<Contract>& myVec);
        bool loadContracts(vector<Contract>& myVec);
};
void ContractStorage::saveContracts(const vector<Contract>& myVec){
    json data;
    json arr = json::array();
    for(int i=0;i<myVec.size();i++){
        json c;
        c["Number"] = myVec[i].number;
        c["Date"] = myVec[i].date;
        c["Title"] = myVec[i].title;
        c["Axes"] = myVec[i].axes;
        c["TotalAsphaltTons"] = myVec[i].totalAsphaltTons;
        c["Contractor"] = myVec[i].contractor;
        c["Consultant"] = myVec[i].consultant;
        c["ConsultantId"] = myVec[i].consultantId;
        c["Hoza"] = myVec[i].hoza;
        c["Supervisor"] = myVec[i].supervisorUsername;
        c["SupervisorName"] = myVec[i].supervisor;
        arr.push_back(c);
    }
    data["Contracts"] = arr;
    if(!writeJsonFile(filename, data)){
        cout << "Error: could not write " << filename << endl;
    }
}
bool ContractStorage::loadContracts(vector<Contract>& myVec){
    ifstream file(filename);
    if(!file.is_open()){
        return false;
    }
    try{
        json data;
        file>>data;
        file.close();
        myVec.clear();
        if(data.contains("Contracts")){
            for(const auto& item:data["Contracts"]){
                Contract c;
                c.number = jsonString(item, "Number");
                c.date = jsonString(item, "Date");
                c.title = jsonString(item, "Title");
                if (item.contains("TotalAsphaltTons") && item["TotalAsphaltTons"].is_number()) c.totalAsphaltTons = item["TotalAsphaltTons"].get<double>();
                if(item.contains("Axes") && item["Axes"].is_array()){
                    for(const auto& a:item["Axes"]){
                        c.axes.push_back(jsonText(a));
                    }
                }
                c.contractor = jsonString(item, "Contractor");
                c.consultant = jsonString(item, "Consultant");
                c.consultantId = jsonString(item, "ConsultantId");
                c.hoza = jsonString(item, "Hoza");
                c.supervisorUsername = jsonString(item, "Supervisor");
                c.supervisor = jsonString(item, "SupervisorName");
                myVec.push_back(c);
            }
        }
        return true;
    }
    catch(...){
        file.close();
        backupCorruptFile(filename);
        return false;
    }
}
struct Axis{
    string name;
    string hoza;
    optional<double> lengthKm;
    optional<double> aadt;
};
struct ActivityType{
    string name;
    bool include;
};
const vector<string> SIDES = {"رفت", "برگشت", "تک‌باند / هر دو"};
const vector<string> LINES = {"کندرو", "تندرو", "شانه", "تمام عرض", "سایر"};

struct SubmitResult{
    bool ok;
    bool duplicate;
    bool forbidden;
    int sid;
    string reply;
    vector<string> errors;
    vector<string> warnings;
    SubmitResult():ok(false),duplicate(false),forbidden(false),sid(0),reply(""){}
};

// where messages for chat ids go (the base class sends nothing)
class Transport{
    public:
        virtual ~Transport(){}
        virtual void send(const string& chatId, const string& text){}
};
class ConsoleTransport : public Transport{
    public:
        void send(const string& chatId, const string& text) override{
            cout << "\n--- پیام به " << chatId << " ---\n" << text << endl;
        }
};

class ReportSystem{
    private:
        vector<User*> users;
        vector<Report> reports;
        int lastReportId;
        int order;
        User* loggedIn;
        UserStorage userStorage;
        ReportStorage reportStorage;
        ContractStorage contractStorage;
        vector<Contract> contracts;
        vector<Axis> axes;
        vector<ActivityType> activities;
        vector<pair<string, string>> approvers;   // chat id -> name
        json configUsers;
        string outputXlsx;
        string xlsxCommand;
        Transport* transport;
        void loadSettings();
        void notifyChat(const string& chatId, const string& text);
        string summaryText(const string& date, const string& contract, const string& supervisor, const vector<Activity>& acts);
        string approverName(const string& id);
        bool approverCommand(const string& chatId, const string& who, const string& t);
        Report* findActive(const string& date, const string& contract);
        json buildRecords();
    public:
        ReportSystem(Transport* t);
        ~ReportSystem();
        User* getLoggedIn() { return loggedIn; }
        void setLoggedIn(User* u) { loggedIn = u; }   // used by the web server: one request = one user
        string getOutputXlsx() { return outputXlsx; }
        string getExportDir();
        vector<User*>& getUsers() { return users; }
        vector<Report>& getReports() { return reports; }
        int& getLastReportId() { return lastReportId; }
        const vector<Contract>& getContracts() { return contracts; }
        const vector<Axis>& getAxes() { return axes; }
        const vector<ActivityType>& getActivityTypes() { return activities; }
        User* findUser(string username);
        Report* findReport(int id);
        // who works under whom: host > admin (senior supervisor) > resident supervisor
        Contract* findContract(const string& number);
        vector<Contract*> contractsFor(User* u);
        bool canReport(User* u, const string& number);
        User* adminOf(User* supervisor);
        bool isUnderAdmin(const Report& r, User* actor);
        string supervisorNameOf(const Contract& c);
        bool validateNationalCode(string naCode);
        bool validatePhone(string phone);
        bool validateMobile(string phone);
        string normalizeNationalCode(string code);
        User* findLoginUser(string input);
        vector<XlsxSheet> exportSheets(User* viewer);
        bool CreateUser(string username, string password, string fullName, string role, string phone, string nationalCode, string note, string adminUsername, string& error);
        bool UpdateUser(User* target, const map<string, string>& changes, string& error, int& unassigned);
        bool SaveContract(Contract c, bool create, string& error);
        bool DeleteContract(const string& number, string& error);
        void saveContracts(){ contractStorage.saveContracts(contracts); }
        bool validateUsername(string username);
        void syncOrderCounter();
        int importConfigUsers();
        void saveUsers(){ userStorage.saveUser(users); }
        void saveReports(){ reportStorage.saveReports(reports, lastReportId); }
        bool SignUp(string nationalCode, string password, string fullName, string phone, string& error);
        bool Login(const string& username, const string& password);
        void signUp(string nationalCode, string password, string fullName, string phone);
        void login(string username, string password);
        void logout();
        void whoami();
        void list_contracts();
        void validateReport(FieldMap& head, vector<FieldMap>& blocks, vector<string>& errors, vector<string>& warns, vector<Activity>& acts);
        SubmitResult SubmitReport(FieldMap head, vector<FieldMap> blocks, string raw, string sender, string chatId);
        SubmitResult SubmitFromJson(const json& body);
        SubmitResult SubmitFromText(const string& text);
        void submit_report(string path);
        void submit_json(string path);
        vector<Report*> GetMyReports();
        vector<Report*> GetPendingReports();
        void my_reports();
        void cancel_report(int id);
        void pending_reports();
        bool ReviewReport(int id, string action, string who, string reason, string& message);
        void approve_report(int id);
        void reject_report(int id, string reason);
        void HandleMessage(const string& chatId, const string& sender, const string& text);
        void exportRecords(const string& notifyChat = "");
};

ReportSystem::ReportSystem(Transport* t):loggedIn(nullptr),transport(t){
    lastReportId = 0;
    order = 0;
    outputXlsx = "output/summary.xlsx";
    xlsxCommand = "";
    loadSettings();
    if(!contractStorage.loadContracts(contracts)){
        contractStorage.saveContracts(contracts);   // first run: the contracts of config.json become contracts.json
    }
    reportStorage.loadReports(reports, lastReportId);
}
ReportSystem::~ReportSystem(){
    for(User* u : users){
        delete u;
    }
    users.clear();
}
void ReportSystem::loadSettings(){
    ifstream file("config.json");
    if(!file.is_open()){
        cout << "Error: config.json not found." << endl;
        return;
    }
    try{
        json cfg;
        file>>cfg;
        file.close();
        if(cfg.contains("contracts")){
            for(const auto& item:cfg["contracts"]){
                Contract c;
                c.number = jsonString(item, "number");
                c.contractor = jsonString(item, "contractor");
                c.consultant = jsonString(item, "consultant");
                c.supervisor = jsonString(item, "supervisor");
                c.hoza = jsonString(item, "hoza");
                c.title = jsonString(item, "title");
                if(item.contains("axes") && item["axes"].is_array()){
                    for(const auto& a:item["axes"]){
                        c.axes.push_back(jsonText(a));
                    }
                }
                contracts.push_back(c);
            }
        }
        if(cfg.contains("axes")){
            for(const auto& item:cfg["axes"]){
                Axis a;
                a.name = jsonString(item, "name");
                a.hoza = jsonString(item, "hoza");
                a.lengthKm = jsonNumber(item, "length_km");
                a.aadt = jsonNumber(item, "aadt");
                axes.push_back(a);
            }
        }
        if(cfg.contains("activities")){
            for(const auto& item:cfg["activities"]){
                ActivityType a;
                a.name = jsonString(item, "name");
                a.include = item.contains("include") && item["include"].is_boolean() && item["include"].get<bool>();
                activities.push_back(a);
            }
        }
        if(cfg.contains("approvers")){
            for(const auto& item:cfg["approvers"]){
                string id = jsonString(item, "id");
                string name = jsonString(item, "name");
                if(name.empty()){
                    name = id;
                }
                if(!id.empty()){
                    approvers.push_back(make_pair(id, name));
                }
            }
        }
        if(cfg.contains("output_xlsx")){
            outputXlsx = jsonString(cfg, "output_xlsx");
        }
        if(cfg.contains("xlsx_command")){
            xlsxCommand = jsonString(cfg, "xlsx_command");
        }
        if(cfg.contains("users")){
            configUsers = cfg["users"];
        }
    }
    catch(...){
        cout << "Error: config.json is not valid." << endl;
    }
}
void ReportSystem::notifyChat(const string& chatId, const string& text){
    if(!chatId.empty() && !startsWith(chatId, "app:") && transport != nullptr){
        transport->send(chatId, text);
    }
}
string ReportSystem::approverName(const string& id){
    for(int i=0;i<approvers.size();i++){
        if(approvers[i].first == id){
            return approvers[i].second;
        }
    }
    return "";
}

// ---------- accounts ----------
User* ReportSystem::findUser(string username){
    for(int i=0;i<users.size();i++){
        if(users[i]->getUsername() == username){
            return users[i];
        }
    }
    return nullptr;
}
bool ReportSystem::validateUsername(string username){
    if(username.length() < 3 || username.length() > 32){
        return false;
    }
    for(unsigned char ch : username){
        if(!isalnum(ch) && ch != '_' && ch != '.'){
            return false;
        }
    }
    return true;
}
void ReportSystem::syncOrderCounter(){
    int maxOrder = -1;
    for(int i=0;i<users.size();i++){
        if(users[i]->getOrder() > maxOrder){
            maxOrder = users[i]->getOrder();
        }
    }
    order = maxOrder + 1;
}
// accounts that were written in the old config.json ("users") are copied once into users.json
int ReportSystem::importConfigUsers(){
    int count = 0;
    if(!configUsers.is_array()){
        return 0;
    }
    for(const auto& item:configUsers){
        string name = jsonString(item, "username");
        string pin = jsonString(item, "pin");
        if(name.empty() || pin.empty() || findUser(name) != nullptr){
            continue;
        }
        string full = jsonString(item, "name");
        if(full.empty()){
            full = name;
        }
        string role = (jsonString(item, "role") == "approver") ? "APPROVER" : "SUPERVISOR";
        vector<string> cs;
        if(item.contains("contracts") && item["contracts"].is_array()){
            for(const auto& c:item["contracts"]){
                cs.push_back(jsonText(c));
            }
        }
        users.push_back(new User(name, sha256(pin), full, role, cs, order));
        order++;
        count++;
    }
    if(count > 0){
        userStorage.saveUser(users);
    }
    return count;
}
// the national code is the username; the mobile number is kept for a forgot-password code later
bool ReportSystem::SignUp(string nationalCode, string password, string fullName, string phone, string& error){
    error = "";
    if(loggedIn != nullptr){
        error = "User already logged in";
        return false;
    }
    string code = normalizeNationalCode(nationalCode);
    if(code.empty()){
        error = "Invalid national code";
        return false;
    }
    if(password.length() < 4){
        error = "Password must be at least 4 characters";
        return false;
    }
    fullName = trimText(fullName);
    if(fullName.empty() || fullName.length() > 80){
        error = "Full name is required (up to 80 characters)";
        return false;
    }
    phone = normalizeText(phone);
    if(!validateMobile(phone)){
        error = "Invalid mobile number";
        return false;
    }
    if(findUser(code) != nullptr){
        error = "User already exists";
        return false;
    }
    for(int i=0;i<users.size();i++){
        if(users[i]->getNationalCode() == code){
            error = "National code already registered";
            return false;
        }
        if(users[i]->getPhone() == phone){
            error = "Phone number already registered";
            return false;
        }
    }
    User* u = new User(code, password, fullName, order);
    u->setNationalCode(code);
    u->setPhone(phone);
    users.push_back(u);
    order++;
    userStorage.saveUser(users);
    return true;
}
bool ReportSystem::Login(const string& username, const string& password){
    if(loggedIn != nullptr){
        return false;
    }
    User* myUser = findLoginUser(username);
    if(myUser == nullptr){
        return false;
    }
    if(!myUser->checkPassWord(password)){
        return false;
    }
    loggedIn = myUser;
    return true;
}
void ReportSystem::signUp(string nationalCode, string password, string fullName, string phone){
    string error;
    if(SignUp(nationalCode, password, fullName, phone, error)){
        cout << "User created." << endl;
    }
    else{
        cout << "Error: " << error << "." << endl;
    }
}
void ReportSystem::login(string username, string password){
    if(Login(username, password)){
        cout << "Logged in." << endl;
        return;
    }
    if(loggedIn != nullptr){
        cout << "Error: User already logged in." << endl;
        return;
    }
    if(findLoginUser(username) == nullptr){
        cout << "Error: User not found." << endl;
        return;
    }
    cout << "Error: Wrong user password." << endl;
}
void ReportSystem::logout(){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    loggedIn = nullptr;
    cout << "Logged out." << endl;
}
void ReportSystem::whoami(){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    cout << loggedIn->getUsername() << " | " << loggedIn->getFullName() << " | " << loggedIn->getRole() << endl;
}
void ReportSystem::list_contracts(){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    vector<Contract*> mine = contractsFor(loggedIn);
    for(int i=0;i<mine.size();i++){
        cout << mine[i]->number << " | " << mine[i]->title << " | " << mine[i]->contractor << " | " << supervisorNameOf(*mine[i]) << endl;
        vector<string> ax = mine[i]->axes;
        if(ax.empty()){
            for(int k=0;k<axes.size();k++){
                ax.push_back(axes[k].name);
            }
        }
        for(int k=0;k<ax.size();k++){
            cout << "    axis: " << ax[k] << endl;
        }
    }
    for(int i=0;i<activities.size();i++){
        cout << "activity: " << activities[i].name << (activities[i].include ? " (km start/end required)" : "") << endl;
    }
    cout << "activity: " << NO_WORK << endl;
}

// ---------- who works under whom: host > admin (senior supervisor) > resident supervisor ----------
Contract* ReportSystem::findContract(const string& number){
    for(int i=0;i<contracts.size();i++){
        if(contracts[i].number == number){
            return &contracts[i];
        }
    }
    return nullptr;
}
string ReportSystem::supervisorNameOf(const Contract& c){
    User* u = findUser(c.supervisorUsername);
    if(u != nullptr){
        return u->getFullName();
    }
    return c.supervisor;
}
User* ReportSystem::adminOf(User* supervisor){
    if(supervisor == nullptr || supervisor->getAdminUsername().empty()){
        return nullptr;
    }
    User* a = findUser(supervisor->getAdminUsername());
    if(a == nullptr || a->getRole() != "APPROVER"){
        return nullptr;
    }
    return a;
}
// a resident supervisor may report only on the contracts that name him
bool ReportSystem::canReport(User* u, const string& number){
    if(u == nullptr || u->getRole() != "SUPERVISOR"){
        return false;
    }
    Contract* c = findContract(number);
    return c != nullptr && c->supervisorUsername == u->getUsername();
}
// host: every contract / admin: contracts of his supervisors / resident supervisor: his own contracts
vector<Contract*> ReportSystem::contractsFor(User* u){
    vector<Contract*> out;
    if(u == nullptr){
        return out;
    }
    for(int i=0;i<contracts.size();i++){
        bool ok = false;
        if(u->isHost()){
            ok = true;
        }
        else if(u->getRole() == "APPROVER"){
            User* s = findUser(contracts[i].supervisorUsername);
            ok = (s != nullptr && s->getAdminUsername() == u->getUsername());
        }
        else{
            ok = (contracts[i].supervisorUsername == u->getUsername());
        }
        if(ok){
            out.push_back(&contracts[i]);
        }
    }
    return out;
}
// an admin may look at and decide on the reports of his own resident supervisors only; the host on all of them
bool ReportSystem::isUnderAdmin(const Report& r, User* actor){
    if(actor == nullptr){
        return false;
    }
    if(actor->isHost()){
        return true;
    }
    if(actor->getRole() != "APPROVER"){
        return false;
    }
    User* s = findUser(r.sender);
    return s != nullptr && s->getRole() == "SUPERVISOR" && s->getAdminUsername() == actor->getUsername();
}
bool ReportSystem::validateNationalCode(string naCode){
    naCode = normalizeText(naCode);
    if(naCode.length() < 8 || naCode.length() > 10){
        return false;
    }
    for(unsigned char ch : naCode){
        if(!isdigit(ch)){
            return false;
        }
    }
    if(naCode.length() == 8){
        naCode = "00" + naCode;
    }
    else if(naCode.length() == 9){
        naCode = "0" + naCode;
    }
    int sum = 0;
    for(int i=0;i<9;i++){
        sum += (naCode[i] - '0') * (10 - i);
    }
    int remainder = sum % 11;
    int checkDigit = naCode[9] - '0';
    if(remainder < 2){
        return checkDigit == remainder;
    }
    return checkDigit == 11 - remainder;
}
bool ReportSystem::validatePhone(string phone){
    phone = normalizeText(phone);
    if(phone.length() != 11 || phone[0] != '0'){
        return false;
    }
    for(unsigned char ch : phone){
        if(!isdigit(ch)){
            return false;
        }
    }
    return true;
}
static string padNationalCode(string code){
    while(code.length() < 10){
        code = "0" + code;
    }
    return code;
}
bool ReportSystem::validateMobile(string phone){
    phone = normalizeText(phone);
    if(phone.length() != 11 || phone.compare(0, 2, "09") != 0){
        return false;
    }
    for(unsigned char ch : phone){
        if(!isdigit(ch)){
            return false;
        }
    }
    return true;
}
// a valid national code in its 10-digit form ("" when it is not valid)
string ReportSystem::normalizeNationalCode(string code){
    code = normalizeText(code);
    if(!validateNationalCode(code)){
        return "";
    }
    return padNationalCode(code);
}
User* ReportSystem::findLoginUser(string input){
    input = trimText(input);
    User* u = findUser(input);
    if(u != nullptr){
        return u;
    }
    string code = normalizeNationalCode(input);
    if(!code.empty()){
        return findUser(code);
    }
    return nullptr;
}
// the host makes an account (admin or resident supervisor) and writes down his details
bool ReportSystem::CreateUser(string username, string password, string fullName, string role, string phone, string nationalCode, string note, string adminUsername, string& error){
    error = "";
    if(!validateUsername(username)){
        error = "Invalid username (3-32 characters: letters, digits, _ or .)";
        return false;
    }
    if(password.length() < 4){
        error = "Password must be at least 4 characters";
        return false;
    }
    fullName = trimText(fullName);
    if(fullName.empty() || fullName.length() > 80){
        error = "Full name is required (up to 80 characters)";
        return false;
    }
    if(role != "SUPERVISOR" && role != "APPROVER"){
        error = "Invalid role";
        return false;
    }
    if(findUser(username) != nullptr){
        error = "User already exists";
        return false;
    }
    map<string, string> fields;
    fields["phone"] = phone;
    fields["national_code"] = nationalCode;
    fields["note"] = note;
    fields["admin"] = adminUsername;
    // the same checks as an edit, on a temporary account
    User* u = new User(username, password, fullName, order);
    u->setRole(role);
    users.push_back(u);
    int unassigned = 0;
    map<string, string> onlyProfile = fields;
    if(!UpdateUser(u, onlyProfile, error, unassigned)){
        users.pop_back();
        delete u;
        return false;
    }
    order++;
    userStorage.saveUser(users);
    return true;
}
// the host changes an account; `changes` holds only the fields that were sent. Everything is checked before anything is changed.
bool ReportSystem::UpdateUser(User* target, const map<string, string>& changes, string& error, int& unassigned){
    error = "";
    unassigned = 0;
    if(target == nullptr){
        error = "User not found";
        return false;
    }
    if(target->isHost()){
        error = "Access denied";
        return false;
    }
    string fullName = target->getFullName(), phone = target->getPhone(), nat = target->getNationalCode();
    string note = target->getNote(), admin = target->getAdminUsername(), newRole = target->getRole(), password = "";
    bool setPassword = false;
    map<string, string>::const_iterator it;
    if((it = changes.find("full_name")) != changes.end()){
        fullName = trimText(it->second);
        if(fullName.empty() || fullName.length() > 80){
            error = "Full name is required (up to 80 characters)";
            return false;
        }
    }
    if((it = changes.find("role")) != changes.end()){
        newRole = it->second;
        if(newRole != "SUPERVISOR" && newRole != "APPROVER"){
            error = "Invalid role";
            return false;
        }
    }
    if((it = changes.find("phone")) != changes.end()){
        phone = normalizeText(it->second);
        if(!phone.empty() && !validatePhone(phone)){
            error = "Invalid phone number";
            return false;
        }
        if(!phone.empty()){
            for(int i=0;i<users.size();i++){
                if(users[i] != target && users[i]->getPhone() == phone){
                    error = "Phone number already registered";
                    return false;
                }
            }
        }
    }
    if((it = changes.find("national_code")) != changes.end()){
        nat = normalizeText(it->second);
        if(!nat.empty()){
            if(!validateNationalCode(nat)){
                error = "Invalid national code";
                return false;
            }
            nat = padNationalCode(nat);
            for(int i=0;i<users.size();i++){
                if(users[i] != target && users[i]->getNationalCode() == nat){
                    error = "National code already registered";
                    return false;
                }
            }
        }
    }
    if((it = changes.find("note")) != changes.end()){
        note = trimText(it->second);
        if(note.length() > 500){
            error = "Note is too long";
            return false;
        }
    }
    if((it = changes.find("password")) != changes.end()){
        password = it->second;
        if(password.length() < 4){
            error = "Password must be at least 4 characters";
            return false;
        }
        setPassword = true;
    }
    bool roleChanges = (newRole != target->getRole());
    if(roleChanges && newRole == "APPROVER"){
        for(int i=0;i<contracts.size();i++){
            if(contracts[i].supervisorUsername == target->getUsername()){
                error = "Unassign his contracts first";
                return false;
            }
        }
        admin = "";
    }
    if((it = changes.find("admin")) != changes.end()){
        admin = trimText(it->second);
    }
    if(!admin.empty()){
        if(newRole != "SUPERVISOR"){
            error = "Only a resident supervisor can have an admin";
            return false;
        }
        User* a = findUser(admin);
        if(a == nullptr || a->getRole() != "APPROVER"){
            error = "Admin not found";
            return false;
        }
    }
    if(roleChanges && target->getRole() == "APPROVER"){
        for(int i=0;i<users.size();i++){
            if(users[i]->getAdminUsername() == target->getUsername()){
                users[i]->setAdminUsername("");
                unassigned++;
            }
        }
    }
    target->setFullName(fullName);
    target->setRole(newRole);
    target->setPhone(phone);
    target->setNationalCode(nat);
    target->setNote(note);
    target->setAdminUsername(admin);
    if(setPassword){
        target->setHashPassword(sha256(password));
    }
    userStorage.saveUser(users);
    return true;
}
static vector<string> cleanList(const vector<string>& in, size_t maxItems, size_t maxLen, bool& tooLong){
    vector<string> out;
    tooLong = false;
    for(int i=0;i<in.size();i++){
        string v = trimText(in[i]);
        if(v.empty() || find(out.begin(), out.end(), v) != out.end()){
            continue;
        }
        if(v.length() > maxLen || out.size() >= maxItems){
            tooLong = true;
            continue;
        }
        out.push_back(v);
    }
    return out;
}
// the host writes a contract: number, kind, axes, contractor, consultant, and the resident supervisor it belongs to
bool ReportSystem::SaveContract(Contract c, bool create, string& error){
    error = "";
    c.number = removeSpaces(normalizeText(c.number));
    if(c.number.empty() || c.number.length() > 64){
        error = "Invalid contract number";
        return false;
    }
    c.title = trimText(c.title);
    if(c.title.empty() || c.title.length() > 200){
        error = "Contract title is required (up to 200 characters)";
        return false;
    }
    bool tooLong = false;
    c.axes = cleanList(c.axes, 20, 100, tooLong);
    if(tooLong){
        error = "Too many or too long axes";
        return false;
    }
    if(c.axes.empty()){
        error = "At least one axis is required";
        return false;
    }
    if (!isfinite(c.totalAsphaltTons) || c.totalAsphaltTons < 0 || (create && c.totalAsphaltTons <= 0)) {
        error = "Invalid total asphalt tons";
        return false;
    }
    c.contractor = trimText(c.contractor);
    c.consultant = trimText(c.consultant);
    c.consultantId = trimText(c.consultantId);
    c.hoza = trimText(c.hoza);
    if(c.contractor.length() > 120 || c.consultant.length() > 120 || c.hoza.length() > 1000){
        error = "Text is too long";
        return false;
    }
    c.supervisorUsername = trimText(c.supervisorUsername);
    if(!c.supervisorUsername.empty()){
        User* u = findUser(c.supervisorUsername);
        if(u == nullptr || u->getRole() != "SUPERVISOR"){
            error = "Resident supervisor not found";
            return false;
        }
    }
    Contract* existing = findContract(c.number);
    if(create){
        if(existing != nullptr){
            error = "Contract already exists";
            return false;
        }
        contracts.push_back(c);
    }
    else{
        if(existing == nullptr){
            error = "Contract not found";
            return false;
        }
        c.supervisor = existing->supervisor;
        *existing = c;
    }
    contractStorage.saveContracts(contracts);
    return true;
}
bool ReportSystem::DeleteContract(const string& number, string& error){
    error = "";
    for(int i=0;i<contracts.size();i++){
        if(contracts[i].number == number){
            for(int j=0;j<reports.size();j++){
                if(reports[j].contract == number && (reports[j].status == "PENDING" || reports[j].status == "APPROVED" || reports[j].status == "REJECTED")){
                    error = "Contract has reports";
                    return false;
                }
            }
            contracts.erase(contracts.begin() + i);
            contractStorage.saveContracts(contracts);
            return true;
        }
    }
    error = "Contract not found";
    return false;
}

// ---------- submitting reports ----------
Report* ReportSystem::findReport(int id){
    for(int i=0;i<reports.size();i++){
        if(reports[i].reportId == id){
            return &reports[i];
        }
    }
    return nullptr;
}
Report* ReportSystem::findActive(const string& date, const string& contract){
    for(int i=0;i<reports.size();i++){
        if(reports[i].date == date && reports[i].contract == contract &&
           (reports[i].status == "PENDING" || reports[i].status == "APPROVED")){
            return &reports[i];
        }
    }
    return nullptr;
}
string ReportSystem::summaryText(const string& date, const string& contract, const string& supervisor, const vector<Activity>& acts){
    string out = "تاریخ " + date + " | قرارداد " + contract + " | ناظر: " + supervisor;
    for(int i=0;i<acts.size();i++){
        const Activity& a = acts[i];
        if(a.isNoWork()){
            out += "\n" + to_string(i + 1) + ") بدون اجرا";
            continue;
        }
        string km = "";
        if(a.kmStart.has_value() && a.kmEnd.has_value()){
            km = " | km " + fmtG(*a.kmStart) + "→" + fmtG(*a.kmEnd);
        }
        out += "\n" + to_string(i + 1) + ") " + a.type + " | " + a.axis + km + " | طول " + fmtG(valueOr0(a.length)) +
               " م | سطح " + fmtG(valueOr0(a.area)) + " م² | " + fmtG(valueOr0(a.tons)) + " تن";
    }
    return out;
}
void ReportSystem::validateReport(FieldMap& head, vector<FieldMap>& blocks, vector<string>& errors, vector<string>& warns, vector<Activity>& acts){
    static const regex dateForm("^(\\d{4})/(\\d{1,2})/(\\d{1,2})$");
    smatch m;
    string d = normalizeText(getField(head, "date"));
    if(!regex_match(d, m, dateForm)){
        errors.push_back("تاریخ نامعتبر است (قالب: 1405/09/04)");
    }
    else{
        int y = stoi(m[1].str()), mo = stoi(m[2].str()), da = stoi(m[3].str());
        if(!(y >= 1400 && y <= 1450 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31)){
            errors.push_back("تاریخ نامعتبر است (قالب: 1405/09/04)");
        }
    }
    string contract = removeSpaces(normalizeText(getField(head, "contract")));
    Contract* chosen = findContract(contract);
    bool contractKnown = (chosen != nullptr);
    if(contract.empty()){
        errors.push_back("شماره قرارداد نوشته نشده");
    }
    else if(!contracts.empty() && !contractKnown){
        errors.push_back("شماره قرارداد «" + contract + "» در فهرست اداره نیست");
    }
    if(getField(head, "supervisor").empty()){
        errors.push_back("نام ناظر مقیم نوشته نشده");
    }
    string workshopStatus = getField(head, "workshop_status");
    string inactiveReason = trimText(getField(head, "inactive_reason"));
    bool workshopInactive = (workshopStatus == "inactive");

    if(!workshopStatus.empty() && workshopStatus != "active" && workshopStatus != "inactive"){
        errors.push_back("وضعیت کارگاه نامعتبر است");
    }
    if(workshopInactive && inactiveReason.empty()){
        errors.push_back("دلیل غیرفعال بودن کارگاه نوشته نشده است");
    }
    if(!workshopInactive && blocks.empty()){
        errors.push_back("هیچ بلوک «📍 فعالیت» پر نشده است");
    }
    map<string, ActivityType> types;
    for(int i=0;i<activities.size();i++){
        types[makeKey(activities[i].name)] = activities[i];
    }
    map<string, string> axisKeys;
    if(chosen != nullptr && !chosen->axes.empty()){
        for(int i=0;i<chosen->axes.size();i++){
            axisKeys[makeKey(chosen->axes[i])] = chosen->axes[i];
        }
    }
    else{
        for(int i=0;i<axes.size();i++){
            axisKeys[makeKey(axes[i].name)] = axes[i].name;
        }
    }
    for(int i=0;i<blocks.size();i++){
        FieldMap& b = blocks[i];
        string p = "فعالیت " + to_string(i + 1) + ": ";
        string tname = makeKey(getField(b, "type"));
        if(tname == makeKey(NO_WORK)){
            Activity none;
            none.type = NO_WORK;
            none.notes = getField(b, "notes");
            acts.push_back(none);
            continue;
        }
        if(types.find(tname) == types.end()){
            errors.push_back(p + "نوع فعالیت نامعتبر است (از فهرست مجاز استفاده کنید)");
            continue;
        }
        ActivityType at = types[tname];
        Activity rec;
        rec.type = at.name;
        rec.county = getField(b, "county");
        rec.side = getField(b, "side");
        rec.line = getField(b, "line");
        rec.notes = getField(b, "notes");
        string ax = makeKey(getField(b, "axis"));
        if(ax.empty()){
            errors.push_back(p + "محور نوشته نشده");
        }
        else if(!axisKeys.empty() && axisKeys.find(ax) == axisKeys.end()){
            errors.push_back(p + "محور «" + getField(b, "axis") + "» در فهرست اداره نیست");
        }
        else{
            rec.axis = axisKeys.empty() ? getField(b, "axis") : axisKeys[ax];
        }
        optional<double> vals[6];
        for(int k=0;k<6;k++){
            NumberResult nr = parseNumber(getField(b, NUMERIC_FIELDS[k]));
            optional<double> v;
            if(nr.state == 2){
                errors.push_back(p + "مقدار «" + NUMERIC_FIELDS[k] + "» عدد نیست");
            }
            else if(nr.state == 1){
                v = nr.value;
                if(!nr.warn.empty()){
                    warns.push_back(p + nr.warn);
                }
                if(*v < 0){
                    errors.push_back(p + "عدد منفی مجاز نیست");
                    v.reset();
                }
            }
            vals[k] = v;
        }
        rec.kmStart = vals[0];
        rec.kmEnd = vals[1];
        rec.length = vals[2];
        rec.width = vals[3];
        rec.area = vals[4];
        rec.tons = vals[5];
        optional<double> ks = vals[0], ke = vals[1], L = vals[2], W = vals[3], A = vals[4], T = vals[5];
        if(at.include && (!ks.has_value() || !ke.has_value())){
            errors.push_back(p + "کیلومتر شروع و پایان الزامی است");
        }
        if(ks.has_value() && ke.has_value()){
            double kl = fabs(*ke - *ks) * 1000;
            if(kl == 0){
                errors.push_back(p + "کیلومتر شروع و پایان یکی است");
            }
            else if(L.has_value() && *L > 0 && fabs(kl - *L) / *L > 0.10){
                errors.push_back(p + "طول از کیلومتراژ (" + fmtF(kl, 0) + " م) با طول اعلامی (" + fmtF(*L, 0) + " م) نمی‌خواند");
            }
            if(!L.has_value()){
                rec.length = nearbyint(kl);
            }
        }
        if(truthy(L) && truthy(W) && truthy(A) && fabs(*L * *W - *A) / *A > 0.05){
            errors.push_back(p + "طول×عرض (" + fmtF(*L * *W, 0) + ") با سطح (" + fmtF(*A, 0) + ") نمی‌خواند");
        }
        if(!A.has_value() && truthy(L) && truthy(W)){
            rec.area = nearbyint(*L * *W);
        }
        if(truthy(T) && truthy(rec.area)){
            double th = *T / *rec.area / 2.35 * 100;
            if(th < 2 || th > 15){
                warns.push_back(p + "ضخامت معادل " + fmtF(th, 1) + " سانتی‌متر غیرعادی است");
            }
        }
        if(!(truthy(rec.length) || truthy(rec.area))){
            errors.push_back(p + "طول یا سطح اجرا نوشته نشده");
        }
        acts.push_back(rec);
    }
    if(head.find("progress") == head.end()){
        warns.push_back("پیشرفت فیزیکی نوشته نشده");
    }
}
SubmitResult ReportSystem::SubmitReport(FieldMap head, vector<FieldMap> blocks, string raw, string sender, string chatId){
    SubmitResult r;
    vector<string> errors, warns;
    vector<Activity> acts;
    validateReport(head, blocks, errors, warns, acts);
    string warnText = "";
    if(!warns.empty()){
        warnText = "\n\nتذکر:";
        for(int i=0;i<warns.size();i++){
            warnText += "\n• " + warns[i];
        }
    }
    if(!errors.empty()){
        string msg = "❌ گزارش ثبت نشد. لطفاً اصلاح و دوباره ارسال کنید:";
        for(int i=0;i<errors.size();i++){
            msg += "\n• " + errors[i];
        }
        r.reply = msg + warnText;
        r.errors = errors;
        r.warnings = warns;
        return r;
    }
    static const regex dateForm("^(\\d{4})/(\\d{1,2})/(\\d{1,2})$");
    smatch m;
    string dateNorm = normalizeText(getField(head, "date"));
    regex_match(dateNorm, m, dateForm);
    char buf[32];
    snprintf(buf, sizeof(buf), "%s/%02d/%02d", m[1].str().c_str(), stoi(m[2].str()), stoi(m[3].str()));
    string date = string(buf);
    string contract = removeSpaces(normalizeText(getField(head, "contract")));
    Report* old = findActive(date, contract);
    if(old != nullptr){
        string msg = "⚠️ برای " + date + " و قرارداد " + contract + " قبلاً گزارش شماره " + to_string(old->reportId) +
                     " ثبت شده (" + statusFa(old->status) + "). برای اصلاح، ناظر عالی باید آن را «اصلاح» کند.";
        r.duplicate = true;
        r.reply = msg;
        r.errors.push_back(msg);
        return r;
    }
    for(int i=0;i<reports.size();i++){
        if(reports[i].date == date && reports[i].contract == contract && reports[i].status == "REJECTED"){
            reports[i].status = "SUPERSEDED";
        }
    }
    Report rep;
    rep.reportId = ++lastReportId;
    rep.date = date;
    rep.contract = contract;
    rep.supervisor = getField(head, "supervisor");
    rep.rawText = raw;
    rep.status = "PENDING";
    rep.sender = sender;
    rep.chatId = chatId;
    rep.createdAt = nowString();
    for(FieldMap::iterator it = head.begin(); it != head.end(); ++it){
        rep.head[it->first] = it->second;
    }
    rep.head["date"] = date;
    rep.head["contract"] = contract;
    for(int i=0;i<acts.size();i++){
        if(!acts[i].isNoWork()){
            rep.activities.push_back(acts[i]);
        }
    }
    reports.push_back(rep);
    reportStorage.saveReports(reports, lastReportId);
    string summ = summaryText(date, contract, getField(head, "supervisor"), acts);
    r.ok = true;
    r.sid = rep.reportId;
    r.warnings = warns;
    r.reply = "✅ گزارش ثبت شد (شماره " + to_string(rep.reportId) + ") و در انتظار تأیید ناظر عالی است.\n" + summ + warnText;
    for(int i=0;i<approvers.size();i++){
        notifyChat(approvers[i].first, "📥 گزارش جدید شماره " + to_string(rep.reportId) + "\n" + summ +
                   "\n\nتأیید: «تأیید " + to_string(rep.reportId) + "»\nبازگشت برای اصلاح: «اصلاح " + to_string(rep.reportId) + ": دلیل»");
    }
    return r;
}
// same fields the mobile app sends to /api/report
SubmitResult ReportSystem::SubmitFromJson(const json& body){
    SubmitResult r;
    if(loggedIn == nullptr){
        r.errors.push_back("ورود لازم است");
        r.reply = "ورود لازم است";
        return r;
    }
    if(!body.is_object()){
        r.errors.push_back("قالب گزارش نامعتبر است");
        r.reply = "قالب گزارش نامعتبر است";
        return r;
    }
    string contractRaw = removeSpaces(normalizeText(body.contains("contract") ? jsonText(body["contract"]) : ""));
    if(!canReport(loggedIn, contractRaw)){
        r.forbidden = true;
        r.errors.push_back("این قرارداد برای شما مجاز نیست");
        r.reply = "این قرارداد برای شما مجاز نیست";
        return r;
    }
    if(adminOf(loggedIn) == nullptr){
        r.forbidden = true;
        r.errors.push_back("ناظر عالی برای شما تعیین نشده است؛ با ادمین اصلی تماس بگیرید");
        r.reply = "ناظر عالی برای شما تعیین نشده است؛ با ادمین اصلی تماس بگیرید";
        return r;
    }
    FieldMap head;
    const char* headKeys[13] = {"date", "contract", "progress", "hours", "weather", "temp", "machines", "workers", "materials", "safety", "events", "workshop_status", "inactive_reason"};
    for(int i=0;i<13;i++){
        if(body.contains(headKeys[i]) && !body[headKeys[i]].is_null()){
            head[headKeys[i]] = jsonText(body[headKeys[i]]);
        }
    }
    head["supervisor"] = loggedIn->getFullName();
    vector<FieldMap> blocks;
    if(body.contains("activities") && body["activities"].is_array()){
        for(const auto& a:body["activities"]){
            FieldMap b;
            if(a.is_object()){
                for(auto it = a.begin(); it != a.end(); ++it){
                    string v = jsonText(it.value());
                    if(!v.empty()){
                        b[it.key()] = v;
                    }
                }
            }
            blocks.push_back(b);
        }
    }
    return SubmitReport(head, blocks, body.dump(-1, ' ', false, json::error_handler_t::replace), loggedIn->getUsername(), "app:" + loggedIn->getUsername());
}
// a report written as text (the same message people used to send in the group)
SubmitResult ReportSystem::SubmitFromText(const string& text){
    SubmitResult r;
    if(loggedIn == nullptr){
        r.errors.push_back("ورود لازم است");
        r.reply = "ورود لازم است";
        return r;
    }
    FieldMap head;
    vector<FieldMap> blocks;
    parseMessage(text, head, blocks);
    string contractRaw = removeSpaces(normalizeText(getField(head, "contract")));
    if(loggedIn->getRole() != "SUPERVISOR" || (!contractRaw.empty() && !canReport(loggedIn, contractRaw))){
        r.forbidden = true;
        r.errors.push_back("این قرارداد برای شما مجاز نیست");
        r.reply = "این قرارداد برای شما مجاز نیست";
        return r;
    }
    if(adminOf(loggedIn) == nullptr){
        r.forbidden = true;
        r.errors.push_back("ناظر عالی برای شما تعیین نشده است؛ با ادمین اصلی تماس بگیرید");
        r.reply = "ناظر عالی برای شما تعیین نشده است؛ با ادمین اصلی تماس بگیرید";
        return r;
    }
    head["supervisor"] = loggedIn->getFullName();
    return SubmitReport(head, blocks, text, loggedIn->getUsername(), "app:" + loggedIn->getUsername());
}
void ReportSystem::submit_report(string path){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    ifstream file(path);
    if(!file.is_open()){
        cout << "Error: File not found." << endl;
        return;
    }
    stringstream buffer;
    buffer << file.rdbuf();
    file.close();
    SubmitResult r = SubmitFromText(buffer.str());
    cout << r.reply << endl;
}
void ReportSystem::submit_json(string path){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    ifstream file(path);
    if(!file.is_open()){
        cout << "Error: File not found." << endl;
        return;
    }
    try{
        json body;
        file>>body;
        file.close();
        SubmitResult r = SubmitFromJson(body);
        cout << r.reply << endl;
    }
    catch(...){
        cout << "Error: File is not valid JSON." << endl;
    }
}
vector<Report*> ReportSystem::GetMyReports(){
    vector<Report*> res;
    if(loggedIn == nullptr){
        return res;
    }
    for(int i=(int)reports.size()-1;i>=0 && res.size() < 60;i--){
        if(reports[i].sender == loggedIn->getUsername() && reports[i].status != "SUPERSEDED"){
            res.push_back(&reports[i]);
        }
    }
    return res;
}
vector<Report*> ReportSystem::GetPendingReports(){
    vector<Report*> res;
    for(int i=0;i<reports.size();i++){
        if(reports[i].status == "PENDING"){
            res.push_back(&reports[i]);
        }
    }
    return res;
}
void ReportSystem::my_reports(){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    vector<Report*> mine = GetMyReports();
    if(mine.empty()){
        cout << "No reports found." << endl;
        return;
    }
    for(int i=0;i<mine.size();i++){
        cout << mine[i]->getReportId() << " | " << mine[i]->getDate() << " | Contract: " << mine[i]->getContract()
             << " | Status: " << mine[i]->getStatus() << " | ";
        if(mine[i]->getStatus() == "REJECTED"){
            cout << "Reason: " << mine[i]->getRejectReason();
        }
        else{
            cout << mine[i]->getCreatedAt();
        }
        cout << endl;
    }
}
void ReportSystem::cancel_report(int id){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    Report* rep = findReport(id);
    if(rep == nullptr){
        cout << "Error: Report not found." << endl;
        return;
    }
    if(rep->sender != loggedIn->getUsername()){
        cout << "Error: Report does not belong to user." << endl;
        return;
    }
    if(rep->status == "PENDING"){
        rep->status = "CANCELLED";
        cout << "Report " << id << " cancelled." << endl;
        reportStorage.saveReports(reports, lastReportId);
    }
    else{
        cout << "Error: Report is not cancellable." << endl;
    }
}

// ---------- approver ----------
void ReportSystem::pending_reports(){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    if(!loggedIn->isApprover()){
        cout << "Error: Access denied." << endl;
        return;
    }
    vector<Report*> pending = GetPendingReports();
    if(pending.empty()){
        cout << "No pending reports." << endl;
        return;
    }
    for(int i=0;i<pending.size();i++){
        cout << pending[i]->getReportId() << " | " << pending[i]->getDate() << " | Contract: " << pending[i]->getContract()
             << " | " << pending[i]->getSupervisor() << endl;
    }
}
bool ReportSystem::ReviewReport(int id, string action, string who, string reason, string& message){
    Report* s = findReport(id);
    if(s == nullptr){
        message = "گزارش " + to_string(id) + " پیدا نشد.";
        return false;
    }
    if(action == "approve"){
        if(s->status != "PENDING"){
            message = "گزارش " + to_string(id) + " در وضعیت «" + statusFa(s->status) + "» است.";
            return false;
        }
        s->status = "APPROVED";
        s->reviewer = who;
        s->reviewedAt = nowString();
        s->rejectReason = "";
        reportStorage.saveReports(reports, lastReportId);
        notifyChat(s->chatId, "✅ گزارش " + s->date + " (شماره " + to_string(id) + ") توسط " + who + " تأیید شد.");
        exportRecords();
        message = "✅ گزارش " + to_string(id) + " تأیید شد.";
        return true;
    }
    reason = trimText(reason);
    if(reason.empty()){
        reason = "بدون توضیح";
    }
    if(s->status != "PENDING" && s->status != "APPROVED"){
        message = "گزارش " + to_string(id) + " قابل اصلاح نیست.";
        return false;
    }
    s->status = "REJECTED";
    s->reviewer = who;
    s->reviewedAt = nowString();
    s->rejectReason = reason;
    reportStorage.saveReports(reports, lastReportId);
    notifyChat(s->chatId, "↩️ گزارش " + s->date + " (شماره " + to_string(id) + ") نیازمند اصلاح است:\n" + reason + "\nلطفاً گزارش اصلاح‌شده را دوباره بفرستید.");
    exportRecords();
    message = "↩️ گزارش " + to_string(id) + " برای اصلاح برگشت داده شد.";
    return true;
}
void ReportSystem::approve_report(int id){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    if(!loggedIn->isApprover()){
        cout << "Error: Access denied." << endl;
        return;
    }
    Report* rep = findReport(id);
    if(rep != nullptr && !isUnderAdmin(*rep, loggedIn)){
        cout << "Error: Access denied." << endl;
        return;
    }
    string message;
    ReviewReport(id, "approve", loggedIn->getFullName(), "", message);
    cout << message << endl;
}
void ReportSystem::reject_report(int id, string reason){
    if(loggedIn == nullptr){
        cout << "Error: No user logged in." << endl;
        return;
    }
    if(!loggedIn->isApprover()){
        cout << "Error: Access denied." << endl;
        return;
    }
    Report* rep = findReport(id);
    if(rep != nullptr && !isUnderAdmin(*rep, loggedIn)){
        cout << "Error: Access denied." << endl;
        return;
    }
    string message;
    ReviewReport(id, "reject", loggedIn->getFullName(), reason, message);
    cout << message << endl;
}

// ---------- chat commands (kept from the old bot) ----------
bool ReportSystem::approverCommand(const string& chatId, const string& who, const string& t){
    static const regex approveForm("^\\s*(?:تایید|تأیید|تاييد)\\s+(\\d+)\\s*$");
    static const regex rejectForm("^\\s*(?:اصلاح|رد)\\s+(\\d+)\\s*:?\\s*([\\s\\S]*)$");
    smatch m;
    string message;
    if(regex_match(t, m, approveForm)){
        try{
            ReviewReport(stoi(m[1].str()), "approve", who, "", message);
        }
        catch(...){
            message = "شماره گزارش نامعتبر است.";
        }
        if(transport != nullptr) transport->send(chatId, message);
        return true;
    }
    if(regex_match(t, m, rejectForm)){
        try{
            ReviewReport(stoi(m[1].str()), "reject", who, m[2].str(), message);
        }
        catch(...){
            message = "شماره گزارش نامعتبر است.";
        }
        if(transport != nullptr) transport->send(chatId, message);
        return true;
    }
    if(t == "در انتظار" || t == "لیست"){
        vector<Report*> p = GetPendingReports();
        string text = "گزارش‌های در انتظار تأیید:\n";
        if(p.empty()){
            text += "موردی نیست.";
        }
        for(int i=0;i<p.size();i++){
            if(i > 0) text += "\n";
            text += "• " + to_string(p[i]->getReportId()) + ": " + p[i]->getDate() + " | " + p[i]->getContract() + " | " + p[i]->getSupervisor();
        }
        if(transport != nullptr) transport->send(chatId, text);
        return true;
    }
    if(t == "خروجی" || t == "/export"){
        exportRecords(chatId);
        return true;
    }
    return false;
}
void ReportSystem::HandleMessage(const string& chatId, const string& sender, const string& text){
    string t = normalizeText(text);
    if(t == "/id" || t == "شناسه من"){
        if(transport != nullptr) transport->send(chatId, "شناسه گفتگو: " + chatId + "\nشناسه شما: " + sender);
        return;
    }
    string who = approverName(sender);
    if(who.empty()){
        who = approverName(chatId);
    }
    if(!who.empty()){
        if(approverCommand(chatId, who, t)){
            return;
        }
    }
    if(t.find("گزارش روزانه") != string::npos && t.find(':') != string::npos){
        FieldMap head;
        vector<FieldMap> blocks;
        parseMessage(text, head, blocks);
        SubmitResult r = SubmitReport(head, blocks, text, sender, chatId);
        if(transport != nullptr) transport->send(chatId, r.reply);
    }
}

// ---------- output for the Excel summary ----------
string ReportSystem::getExportDir(){
    filesystem::path dir = filesystem::path(outputXlsx).parent_path();
    if(dir.empty()){
        dir = "output";
    }
    return dir.string();
}
json ReportSystem::buildRecords(){
    vector<Report*> list;
    for(int i=0;i<reports.size();i++){
        if(reports[i].status == "PENDING" || reports[i].status == "APPROVED" || reports[i].status == "REJECTED"){
            list.push_back(&reports[i]);
        }
    }
    stable_sort(list.begin(), list.end(), [](Report* a, Report* b){
        if(a->date != b->date) return a->date < b->date;
        return a->reportId < b->reportId;
    });
    json out = json::array();
    for(int i=0;i<list.size();i++){
        Report* r = list[i];
        bool approved = (r->status == "APPROVED");
        for(int j=0;j<r->activities.size();j++){
            Activity& a = r->activities[j];
            json rec;
            rec["date"] = r->date;
            rec["contract"] = r->contract;
            rec["axis"] = textOrNull(safeCell(a.axis));
            rec["type"] = a.type;
            rec["side"] = textOrNull(safeCell(a.side));
            rec["line"] = textOrNull(safeCell(a.line));
            rec["km_start"] = numberOrNull(a.kmStart);
            rec["km_end"] = numberOrNull(a.kmEnd);
            rec["length"] = numberOrNull(a.length);
            rec["width"] = numberOrNull(a.width);
            rec["area"] = numberOrNull(a.area);
            rec["tons"] = numberOrNull(a.tons);
            rec["supervisor"] = textOrNull(safeCell(r->supervisor));
            rec["notes"] = textOrNull(safeCell(a.notes));
            rec["status"] = statusFa(r->status);
            rec["approver"] = approved ? textOrNull(safeCell(r->reviewer)) : json(nullptr);
            rec["approved_date"] = approved ? textOrNull(r->reviewedAt.substr(0, 10)) : json(nullptr);
            out.push_back(rec);
        }
    }
    return out;
}
// every report the viewer may see, ready for Excel: all reports together in one sheet (a row per activity) and the contracts in a second one.
// The host gets everything; a senior supervisor gets only the reports of his own resident supervisors.
vector<XlsxSheet> ReportSystem::exportSheets(User* viewer){
    XlsxSheet rs;
    rs.name = "گزارش‌ها";
    rs.headers = {"شماره گزارش", "تاریخ گزارش", "شماره قرارداد", "نوع قرارداد", "محور", "نوع فعالیت", "سمت", "خط",
                  "کیلومتر شروع", "کیلومتر پایان", "طول (متر)", "عرض متوسط (متر)", "سطح (متر مربع)", "آسفالت (تن)", "توضیح فعالیت",
                  "ناظر مقیم", "ناظر عالی", "پیشرفت فیزیکی (٪)", "ساعت کار", "وضعیت کارگاه و هوا", "دما", "ماشین‌آلات فعال",
                  "نیروی انسانی", "مصالح عمده وارده", "ایمنی و حوادث", "رویدادها و پیشنهادها",
                  "وضعیت", "بررسی‌کننده", "دلیل برگشت", "تاریخ بررسی", "زمان ثبت"};
    rs.widths = {10, 13, 14, 30, 22, 20, 12, 12, 13, 13, 12, 14, 14, 13, 28, 20, 20, 14, 14, 20, 14, 24, 16, 22, 24, 28, 16, 20, 28, 18, 18};
    vector<Report*> list;
    for(int i=0;i<reports.size();i++){
        bool visible = (reports[i].status == "PENDING" || reports[i].status == "APPROVED" || reports[i].status == "REJECTED");
        if(visible && isUnderAdmin(reports[i], viewer)){
            list.push_back(&reports[i]);
        }
    }
    stable_sort(list.begin(), list.end(), [](Report* a, Report* b){
        if(a->date != b->date) return a->date < b->date;
        return a->reportId < b->reportId;
    });
    auto num = [](const optional<double>& v){
        return v.has_value() ? XlsxCell::Number(*v) : XlsxCell();
    };
    for(int i=0;i<list.size();i++){
        Report* r = list[i];
        Contract* c = findContract(r->contract);
        User* sender = findUser(r->sender);
        User* admin = (sender != nullptr && sender->getRole() == "SUPERVISOR") ? adminOf(sender) : nullptr;
        NumberResult progress = parseNumber(jsonString(r->head, "progress"));
        size_t rowsOfReport = r->activities.empty() ? 1 : r->activities.size();
        for(size_t j=0;j<rowsOfReport;j++){
            const Activity* a = r->activities.empty() ? nullptr : &r->activities[j];
            vector<XlsxCell> row;
            row.push_back(XlsxCell::Number(r->reportId));
            row.push_back(XlsxCell::Text(r->date));
            row.push_back(XlsxCell::Text(r->contract));
            row.push_back(XlsxCell::Text(c != nullptr ? c->title : ""));
            row.push_back(XlsxCell::Text(a != nullptr ? a->axis : ""));
            row.push_back(XlsxCell::Text(a != nullptr ? a->type : NO_WORK));
            row.push_back(XlsxCell::Text(a != nullptr ? a->side : ""));
            row.push_back(XlsxCell::Text(a != nullptr ? a->line : ""));
            row.push_back(a != nullptr ? num(a->kmStart) : XlsxCell());
            row.push_back(a != nullptr ? num(a->kmEnd) : XlsxCell());
            row.push_back(a != nullptr ? num(a->length) : XlsxCell());
            row.push_back(a != nullptr ? num(a->width) : XlsxCell());
            row.push_back(a != nullptr ? num(a->area) : XlsxCell());
            row.push_back(a != nullptr ? num(a->tons) : XlsxCell());
            row.push_back(XlsxCell::Text(a != nullptr ? a->notes : ""));
            row.push_back(XlsxCell::Text(r->supervisor));
            row.push_back(XlsxCell::Text(admin != nullptr ? admin->getFullName() : ""));
            if(progress.state == 1 && progress.warn.empty()){
                row.push_back(XlsxCell::Number(progress.value));
            }
            else{
                row.push_back(XlsxCell::Text(jsonString(r->head, "progress")));
            }
            const char* extras[8] = {"hours", "weather", "temp", "machines", "workers", "materials", "safety", "events"};
            for(int k=0;k<8;k++){
                row.push_back(XlsxCell::Text(jsonString(r->head, extras[k])));
            }
            row.push_back(XlsxCell::Text(statusFa(r->status)));
            row.push_back(XlsxCell::Text(r->reviewer));
            row.push_back(XlsxCell::Text(r->rejectReason));
            row.push_back(XlsxCell::Text(r->reviewedAt));
            row.push_back(XlsxCell::Text(r->createdAt));
            rs.rows.push_back(row);
        }
    }

    XlsxSheet cs;
    cs.name = "قراردادها";
    cs.headers = {"شماره قرارداد", "نوع قرارداد", "محور", "پیمانکار", "مشاور", "ناظر مقیم", "ناظر عالی", "تعداد گزارش‌ها"};
    cs.widths = {16, 34, 26, 26, 26, 22, 22, 14};
    vector<Contract*> mine = contractsFor(viewer);
    for(int i=0;i<mine.size();i++){
        User* s2 = findUser(mine[i]->supervisorUsername);
        User* admin = adminOf(s2);
        string axes;
        for(int k=0;k<mine[i]->axes.size();k++){
            axes += (k ? "، " : "") + mine[i]->axes[k];
        }
        int count = 0;
        for(int k=0;k<list.size();k++){
            if(list[k]->contract == mine[i]->number){
                count++;
            }
        }
        vector<XlsxCell> row;
        row.push_back(XlsxCell::Text(mine[i]->number));
        row.push_back(XlsxCell::Text(mine[i]->title));
        row.push_back(XlsxCell::Text(axes));
        row.push_back(XlsxCell::Text(mine[i]->contractor));
        row.push_back(XlsxCell::Text(mine[i]->consultant));
        row.push_back(XlsxCell::Text(supervisorNameOf(*mine[i])));
        row.push_back(XlsxCell::Text(admin != nullptr ? admin->getFullName() : ""));
        row.push_back(XlsxCell::Number(count));
        cs.rows.push_back(row);
    }
    vector<XlsxSheet> out;
    out.push_back(rs);
    out.push_back(cs);
    return out;
}
string csvCell(const string& s){
    if(s.find_first_of(",\"\n\r") == string::npos){
        return s;
    }
    string o = "\"";
    for(char c : s){
        if(c == '"') o += "\"\"";
        else o += c;
    }
    o += "\"";
    return o;
}
void ReportSystem::exportRecords(const string& notifyChat){
    try{
        filesystem::path dir = getExportDir();
        filesystem::create_directories(dir);
        json recs = buildRecords();
        json data;
        data["records"] = recs;
        json cs = json::array();
        for(int i=0;i<contracts.size();i++){
            cs.push_back(json::array({contracts[i].number, textOrNull(contracts[i].contractor), textOrNull(contracts[i].consultant),
                                      textOrNull(supervisorNameOf(contracts[i])), textOrNull(contracts[i].hoza)}));
        }
        json as = json::array();
        for(int i=0;i<axes.size();i++){
            as.push_back(json::array({axes[i].name, textOrNull(axes[i].hoza), numberOrNull(axes[i].lengthKm), numberOrNull(axes[i].aadt)}));
        }
        data["contracts"] = cs;
        data["axes"] = as;
        data["N"] = max(3000, (((int)recs.size() + 300) / 1000 + 1) * 1000);
        string jsonPath = (dir / "records.json").string();
        string csvPath = (dir / "records.csv").string();
        if(!writeJsonFile(jsonPath, data)){
            throw runtime_error("json");
        }
        ofstream csv(csvPath);
        if(!csv.is_open()){
            throw runtime_error("csv");
        }
        csv << "\xEF\xBB\xBF";
        const char* heads[17] = {"تاریخ", "شماره قرارداد", "محور", "نوع فعالیت", "باند / سمت", "محل / خط", "کیلومتراژ شروع (km)", "کیلومتراژ پایان (km)",
                                 "طول (m)", "عرض (m)", "سطح (m²)", "وزن آسفالت (تن)", "ناظر", "توضیحات", "وضعیت تأیید", "ناظر عالی تأییدکننده", "تاریخ تأیید"};
        const char* keys[17] = {"date", "contract", "axis", "type", "side", "line", "km_start", "km_end", "length", "width", "area", "tons",
                                "supervisor", "notes", "status", "approver", "approved_date"};
        for(int k=0;k<17;k++){
            csv << (k ? "," : "") << csvCell(heads[k]);
        }
        csv << "\n";
        for(const auto& rec:recs){
            for(int k=0;k<17;k++){
                string cell = "";
                if(rec[keys[k]].is_number()){
                    cell = fmtNum(rec[keys[k]].get<double>());
                }
                else if(rec[keys[k]].is_string()){
                    cell = rec[keys[k]].get<string>();
                }
                csv << (k ? "," : "") << csvCell(cell);
            }
            csv << "\n";
        }
        csv.close();
        if(!xlsxCommand.empty()){
            int code = system(xlsxCommand.c_str());
            if(code != 0){
                cout << "Error: xlsx_command failed." << endl;
                if(!notifyChat.empty() && transport != nullptr){
                    transport->send(notifyChat, "⚠️ ساخت فایل اکسل با خطا روبه‌رو شد؛ خروجی داده در " + jsonPath + " آماده است.");
                }
                return;
            }
        }
        if(!notifyChat.empty() && transport != nullptr){
            transport->send(notifyChat, "📊 فایل خلاصه به‌روز شد: " + (xlsxCommand.empty() ? jsonPath : outputXlsx));
        }
    }
    catch(...){
        cout << "Error: export failed." << endl;
        if(!notifyChat.empty() && transport != nullptr){
            transport->send(notifyChat, "⚠️ ساخت فایل خروجی با خطا روبه‌رو شد؛ لاگ سرور را ببینید.");
        }
    }
}

#ifndef REPORT_SERVER
int main (){
    Transport quiet;
    ReportSystem rs(&quiet);
    UserStorage userStorage;
    if(!userStorage.loadUser(rs.getUsers())){
        int imported = rs.importConfigUsers();
        if(imported > 0){
            cout << imported << " account(s) from config.json were imported." << endl;
        }
    }
    rs.syncOrderCounter();
    string cmd, username, password, path;
    cout << "Type help to see commands." << endl;
    while(true){
        cout << "Command: ";
        if(!(cin >> cmd)){
            break;
        }
        if(cmd == "signUp"){
            string fullName, phone;
            cout << "Enter National Code: ";
            cin >> username;
            cout << "Enter Mobile Number: ";
            cin >> phone;
            cout << "Enter Password: ";
            cin >> password;
            cout << "Enter Full Name: ";
            cin >> ws;
            getline(cin, fullName);
            rs.signUp(username, password, fullName, phone);
            cout << endl;
        }
        else if(cmd == "login"){
            cout << "Enter username: ";
            cin >> username;
            cout << "Enter password: ";
            cin >> password;
            rs.login(username, password);
            cout << endl;
        }
        else if(cmd == "logout"){
            rs.logout();
            cout << endl;
        }
        else if(cmd == "whoami"){
            rs.whoami();
            cout << endl;
        }
        else if(cmd == "list_contracts"){
            rs.list_contracts();
            cout << endl;
        }
        else if(cmd == "submit_report"){
            cout << "Enter file path: ";
            cin >> ws;
            getline(cin, path);
            rs.submit_report(path);
            cout << endl;
        }
        else if(cmd == "submit_json"){
            cout << "Enter file path: ";
            cin >> ws;
            getline(cin, path);
            rs.submit_json(path);
            cout << endl;
        }
        else if(cmd == "my_reports"){
            rs.my_reports();
            cout << endl;
        }
        else if(cmd == "cancel_report"){
            int id;
            cout << "Enter Report ID: ";
            cin >> id;
            rs.cancel_report(id);
            cout << endl;
        }
        else if(cmd == "pending"){
            rs.pending_reports();
            cout << endl;
        }
        else if(cmd == "approve"){
            int id;
            cout << "Enter Report ID: ";
            cin >> id;
            rs.approve_report(id);
            cout << endl;
        }
        else if(cmd == "reject"){
            int id;
            string reason;
            cout << "Enter Report ID: ";
            cin >> id;
            cout << "Enter reason: ";
            cin >> ws;
            getline(cin, reason);
            rs.reject_report(id, reason);
            cout << endl;
        }
        else if(cmd == "Exit" || cmd == "EOF" || cmd == "exit"){
            rs.saveReports();
            cout << "Data saved." << endl;
            break;
        }
        else if(cmd == "help" || cmd == "HELP" || cmd == "Help"){
            cout << "Available commands:" << endl;
            cout << "signUp _ ";
            cout << "login _ ";
            cout << "logout _ ";
            cout << "whoami _ ";
            cout << "list_contracts _ ";
            cout << "submit_report _ ";
            cout << "submit_json _ ";
            cout << "my_reports _ ";
            cout << "cancel_report _ ";
            cout << "pending _ (approver) ";
            cout << "approve _ (approver) ";
            cout << "reject _ (approver) ";
            cout << "Exit" << endl;
        }
        else{
            cout << "Invalid command! Please try again." << endl;
        }
    }
    return 0;
}
#endif
