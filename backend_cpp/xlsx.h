#pragma once
// A small .xlsx writer: no libraries needed. It builds the zip (without compression) and the XML of the sheets by hand.
// Every sheet: one header row (bold, blue), right-to-left, first row frozen, filter buttons, text stored as inline strings.
#include <string>
#include <vector>
#include <cstdint>
#include <cstdio>
using namespace std;

struct XlsxCell{
    int kind;          // 0 = empty, 1 = text, 2 = number
    string text;
    double number;
    XlsxCell():kind(0),number(0.0){}
    static XlsxCell Text(const string& t){
        XlsxCell c;
        if(!t.empty()){
            c.kind = 1;
            c.text = t;
        }
        return c;
    }
    static XlsxCell Number(double v){
        XlsxCell c;
        c.kind = 2;
        c.number = v;
        return c;
    }
};
struct XlsxSheet{
    string name;
    vector<string> headers;
    vector<int> widths;
    vector<vector<XlsxCell>> rows;
};

inline string xlsxColumnName(int index){      // 0 -> A, 25 -> Z, 26 -> AA
    string name;
    index++;
    while(index > 0){
        int rest = (index - 1) % 26;
        name = string(1, (char)('A' + rest)) + name;
        index = (index - 1) / 26;
    }
    return name;
}
// text for XML: control characters that XML does not allow are dropped, & < > " are escaped
inline string xlsxEscape(const string& in){
    string out;
    for(size_t i = 0; i < in.size(); i++){
        unsigned char c = in[i];
        if(c < 0x20 && c != '\t' && c != '\n' && c != '\r'){
            continue;
        }
        if(c == '&') out += "&amp;";
        else if(c == '<') out += "&lt;";
        else if(c == '>') out += "&gt;";
        else if(c == '"') out += "&quot;";
        else out += (char)c;
    }
    return out;
}
inline string xlsxNumber(double v){
    char buf[64];
    snprintf(buf, sizeof(buf), "%.15g", v);
    return string(buf);
}
inline string xlsxSheetXml(const XlsxSheet& s){
    int cols = (int)s.headers.size();
    string x = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    x += "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">";
    x += "<sheetViews><sheetView rightToLeft=\"1\" workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/>";
    x += "<selection pane=\"bottomLeft\" activeCell=\"A2\" sqref=\"A2\"/></sheetView></sheetViews>";
    x += "<sheetFormatPr defaultRowHeight=\"18\"/>";
    x += "<cols>";
    for(int j = 0; j < cols; j++){
        int w = (j < (int)s.widths.size()) ? s.widths[j] : 16;
        x += "<col min=\"" + to_string(j + 1) + "\" max=\"" + to_string(j + 1) + "\" width=\"" + to_string(w) + "\" customWidth=\"1\"/>";
    }
    x += "</cols><sheetData>";
    x += "<row r=\"1\" ht=\"30\" customHeight=\"1\">";
    for(int j = 0; j < cols; j++){
        x += "<c r=\"" + xlsxColumnName(j) + "1\" s=\"1\" t=\"inlineStr\"><is><t>" + xlsxEscape(s.headers[j]) + "</t></is></c>";
    }
    x += "</row>";
    for(size_t i = 0; i < s.rows.size(); i++){
        string r = to_string(i + 2);
        x += "<row r=\"" + r + "\">";
        for(size_t j = 0; j < s.rows[i].size() && (int)j < cols; j++){
            const XlsxCell& c = s.rows[i][j];
            string ref = xlsxColumnName((int)j) + r;
            if(c.kind == 1){
                x += "<c r=\"" + ref + "\" t=\"inlineStr\"><is><t xml:space=\"preserve\">" + xlsxEscape(c.text) + "</t></is></c>";
            }
            else if(c.kind == 2){
                x += "<c r=\"" + ref + "\"><v>" + xlsxNumber(c.number) + "</v></c>";
            }
        }
        x += "</row>";
    }
    x += "</sheetData>";
    x += "<autoFilter ref=\"A1:" + xlsxColumnName(cols > 0 ? cols - 1 : 0) + to_string(s.rows.size() + 1) + "\"/>";
    x += "</worksheet>";
    return x;
}

// ---------- zip (method "stored", no compression) ----------
inline uint32_t xlsxCrc32(const string& data){
    static uint32_t table[256];
    static bool ready = false;
    if(!ready){
        for(uint32_t i = 0; i < 256; i++){
            uint32_t c = i;
            for(int k = 0; k < 8; k++){
                c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
            }
            table[i] = c;
        }
        ready = true;
    }
    uint32_t crc = 0xFFFFFFFFu;
    for(size_t i = 0; i < data.size(); i++){
        crc = table[(crc ^ (unsigned char)data[i]) & 0xFF] ^ (crc >> 8);
    }
    return crc ^ 0xFFFFFFFFu;
}
inline void xlsxPut16(string& o, uint32_t v){
    o += (char)(v & 0xFF);
    o += (char)((v >> 8) & 0xFF);
}
inline void xlsxPut32(string& o, uint32_t v){
    xlsxPut16(o, v & 0xFFFF);
    xlsxPut16(o, (v >> 16) & 0xFFFF);
}
inline string xlsxZip(const vector<pair<string, string>>& files){
    const uint32_t dosTime = 0;
    const uint32_t dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    string out, central;
    for(size_t i = 0; i < files.size(); i++){
        const string& name = files[i].first;
        const string& data = files[i].second;
        uint32_t offset = (uint32_t)out.size();
        uint32_t crc = xlsxCrc32(data);
        xlsxPut32(out, 0x04034b50);
        xlsxPut16(out, 20);
        xlsxPut16(out, 0);
        xlsxPut16(out, 0);
        xlsxPut16(out, dosTime);
        xlsxPut16(out, dosDate);
        xlsxPut32(out, crc);
        xlsxPut32(out, (uint32_t)data.size());
        xlsxPut32(out, (uint32_t)data.size());
        xlsxPut16(out, (uint32_t)name.size());
        xlsxPut16(out, 0);
        out += name;
        out += data;
        xlsxPut32(central, 0x02014b50);
        xlsxPut16(central, 20);
        xlsxPut16(central, 20);
        xlsxPut16(central, 0);
        xlsxPut16(central, 0);
        xlsxPut16(central, dosTime);
        xlsxPut16(central, dosDate);
        xlsxPut32(central, crc);
        xlsxPut32(central, (uint32_t)data.size());
        xlsxPut32(central, (uint32_t)data.size());
        xlsxPut16(central, (uint32_t)name.size());
        xlsxPut16(central, 0);
        xlsxPut16(central, 0);
        xlsxPut16(central, 0);
        xlsxPut16(central, 0);
        xlsxPut32(central, 0);
        xlsxPut32(central, offset);
        central += name;
    }
    uint32_t centralStart = (uint32_t)out.size();
    out += central;
    xlsxPut32(out, 0x06054b50);
    xlsxPut16(out, 0);
    xlsxPut16(out, 0);
    xlsxPut16(out, (uint32_t)files.size());
    xlsxPut16(out, (uint32_t)files.size());
    xlsxPut32(out, (uint32_t)central.size());
    xlsxPut32(out, centralStart);
    xlsxPut16(out, 0);
    return out;
}

// the whole .xlsx file as bytes
inline string buildXlsx(const vector<XlsxSheet>& sheets){
    const string xmlHead = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const string rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    vector<pair<string, string>> files;

    string types = xmlHead + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
        "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
        "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
        "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>"
        "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>";
    for(size_t i = 0; i < sheets.size(); i++){
        types += "<Override PartName=\"/xl/worksheets/sheet" + to_string(i + 1) + ".xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
    }
    types += "</Types>";
    files.push_back(make_pair("[Content_Types].xml", types));

    files.push_back(make_pair("_rels/.rels", xmlHead + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
        "<Relationship Id=\"rId1\" Type=\"" + rel + "/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>"));

    string workbook = xmlHead + "<workbook xmlns=\"" + ns + "\" xmlns:r=\"" + rel + "\"><sheets>";
    string workbookRels = xmlHead + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">";
    for(size_t i = 0; i < sheets.size(); i++){
        string id = to_string(i + 1);
        workbook += "<sheet name=\"" + xlsxEscape(sheets[i].name) + "\" sheetId=\"" + id + "\" r:id=\"rId" + id + "\"/>";
        workbookRels += "<Relationship Id=\"rId" + id + "\" Type=\"" + rel + "/worksheet\" Target=\"worksheets/sheet" + id + ".xml\"/>";
        files.push_back(make_pair("xl/worksheets/sheet" + id + ".xml", xlsxSheetXml(sheets[i])));
    }
    workbook += "</sheets></workbook>";
    workbookRels += "<Relationship Id=\"rId" + to_string(sheets.size() + 1) + "\" Type=\"" + rel + "/styles\" Target=\"styles.xml\"/></Relationships>";
    files.push_back(make_pair("xl/workbook.xml", workbook));
    files.push_back(make_pair("xl/_rels/workbook.xml.rels", workbookRels));

    files.push_back(make_pair("xl/styles.xml", xmlHead + "<styleSheet xmlns=\"" + ns + "\">"
        "<fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Tahoma\"/></font>"
        "<font><b/><sz val=\"11\"/><color rgb=\"FFFFFFFF\"/><name val=\"Tahoma\"/></font></fonts>"
        "<fills count=\"3\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill>"
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF1F4E78\"/><bgColor indexed=\"64\"/></patternFill></fill></fills>"
        "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
        "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
        "<cellXfs count=\"2\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>"
        "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"0\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyAlignment=\"1\">"
        "<alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf></cellXfs>"
        "<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>"));
    return xlsxZip(files);
}
