#include <iostream>
#include <string>
#include <vector>
#include <sstream>
#include <fstream>

#define REPORT_SERVER
#include "user.cpp"

using namespace std;
using json = nlohmann::json;

void list_users(ReportSystem& rs){
    vector<User*>& users = rs.getUsers();
    if(users.empty()){
        cout << "No users found." << endl;
        return;
    }
    for(int i=0;i<users.size();i++){
        cout << users[i]->getUsername() << " | " << users[i]->getFullName() << " | " << users[i]->getRole() << " | Contracts: ";
        vector<string> cs = users[i]->getContracts();
        if(cs.empty()){
            cout << "all";
        }
        for(int j=0;j<cs.size();j++){
            cout << (j ? "," : "") << cs[j];
        }
        cout << endl;
    }
}
void set_role(ReportSystem& rs, string username, string role){
    User* u = rs.findUser(username);
    if(u == nullptr){
        cout << "Error: User not found." << endl;
        return;
    }
    if(role != "SUPERVISOR" && role != "APPROVER" && role != "HOST"){
        cout << "Error: Role must be SUPERVISOR, APPROVER or HOST." << endl;
        return;
    }
    u->setRole(role);
    rs.saveUsers();
    cout << username << " is now " << role << "." << endl;
}
void set_contracts(ReportSystem& rs, string username, string list){
    User* u = rs.findUser(username);
    if(u == nullptr){
        cout << "Error: User not found." << endl;
        return;
    }
    vector<string> cs;
    if(list != "all"){
        stringstream ss(list);
        string item;
        while(getline(ss, item, ',')){
            item = removeSpaces(normalizeText(item));
            if(!item.empty()){
                cs.push_back(item);
            }
        }
    }
    u->setContracts(cs);
    rs.saveUsers();
    cout << "Contracts updated." << endl;
}
void set_password(ReportSystem& rs, string username, string password){
    User* u = rs.findUser(username);
    if(u == nullptr){
        cout << "Error: User not found." << endl;
        return;
    }
    if(password.length() < 4){
        cout << "Error: Password must be at least 4 characters." << endl;
        return;
    }
    u->setHashPassword(sha256(password));
    rs.saveUsers();
    cout << "Password changed." << endl;
}
void delete_user(ReportSystem& rs, string username){
    vector<User*>& users = rs.getUsers();
    for(int i=0;i<users.size();i++){
        if(users[i]->getUsername() == username){
            if(rs.getLoggedIn() == users[i]){
                cout << "Error: User is logged in." << endl;
                return;
            }
            delete users[i];
            users.erase(users.begin() + i);
            rs.saveUsers();
            cout << "User deleted." << endl;
            return;
        }
    }
    cout << "Error: User not found." << endl;
}
void list_reports(ReportSystem& rs, string status){
    vector<Report>& reports = rs.getReports();
    int count = 0;
    for(int i=0;i<reports.size();i++){
        if(!status.empty() && status != "all" && reports[i].getStatus() != status){
            continue;
        }
        cout << reports[i].getReportId() << " | " << reports[i].getDate() << " | Contract: " << reports[i].getContract()
             << " | " << reports[i].getSupervisor() << " | " << reports[i].getStatus() << " | by " << reports[i].getSender() << endl;
        count++;
    }
    if(count == 0){
        cout << "No reports found." << endl;
    }
}

int main (){
    ConsoleTransport console;
    ReportSystem rs(&console);
    UserStorage userStorage;
    if(!userStorage.loadUser(rs.getUsers())){
        int imported = rs.importConfigUsers();
        if(imported > 0){
            cout << imported << " account(s) from config.json were imported." << endl;
        }
    }
    rs.syncOrderCounter();
    string cmd, a, b, c;
    cout << "Type help to see commands." << endl;
    while(true){
        cout << "Command: ";
        if(!(cin >> cmd)){
            break;
        }
        if(cmd == "list_users"){
            list_users(rs);
            cout << endl;
        }
        else if(cmd == "set_role"){
            cout << "Enter username and role (SUPERVISOR / APPROVER / HOST): ";
            cin >> a >> b;
            set_role(rs, a, b);
            cout << endl;
        }
        else if(cmd == "set_contracts"){
            cout << "Enter username and contract numbers (comma separated, or all): ";
            cin >> a >> b;
            set_contracts(rs, a, b);
            cout << endl;
        }
        else if(cmd == "set_password"){
            cout << "Enter username and new password: ";
            cin >> a >> b;
            set_password(rs, a, b);
            cout << endl;
        }
        else if(cmd == "delete_user"){
            cout << "Enter username: ";
            cin >> a;
            delete_user(rs, a);
            cout << endl;
        }
        else if(cmd == "list_reports"){
            cout << "Enter status (PENDING / APPROVED / REJECTED / CANCELLED / SUPERSEDED / all): ";
            cin >> a;
            list_reports(rs, a);
            cout << endl;
        }
        else if(cmd == "list_contracts"){
            for(const Contract& ct : rs.getContracts()){
                cout << ct.number << " | " << ct.title << " | " << ct.contractor << endl;
            }
            cout << endl;
        }
        else if(cmd == "export"){
            rs.exportRecords("console");
            cout << endl;
        }
        else if(cmd == "approve" || cmd == "reject"){
            int id;
            string reason, message;
            cout << "Enter Report ID: ";
            cin >> id;
            if(cmd == "reject"){
                cout << "Enter reason: ";
                cin >> ws;
                getline(cin, reason);
            }
            rs.ReviewReport(id, cmd, "Admin", reason, message);
            cout << message << endl;
            cout << endl;
        }
        else if(cmd == "simulate"){
            // runs one chat message through the old group-bot path: simulate <chat> <sender> <file>
            cout << "Enter chat id, sender id and file path: ";
            cin >> a >> b;
            cin >> ws;
            getline(cin, c);
            ifstream file(c);
            if(!file.is_open()){
                cout << "Error: File not found." << endl;
                continue;
            }
            stringstream buffer;
            buffer << file.rdbuf();
            rs.HandleMessage(a, b, buffer.str());
            cout << endl;
        }
        else if(cmd == "simulate_text"){
            // simulate_text <chat> <sender> <text...>   (for commands like: تأیید 1)
            cout << "Enter chat id, sender id and text: ";
            cin >> a >> b;
            cin >> ws;
            getline(cin, c);
            rs.HandleMessage(a, b, c);
            cout << endl;
        }
        else if(cmd == "Exit" || cmd == "EOF" || cmd == "exit"){
            rs.saveReports();
            cout << "Data saved." << endl;
            break;
        }
        else if(cmd == "help" || cmd == "HELP" || cmd == "Help"){
            cout << "Available commands:" << endl;
            cout << "list_users _ ";
            cout << "set_role _ ";
            cout << "set_contracts _ ";
            cout << "set_password _ ";
            cout << "delete_user _ ";
            cout << "list_reports _ ";
            cout << "list_contracts _ ";
            cout << "approve _ ";
            cout << "reject _ ";
            cout << "export _ ";
            cout << "simulate _ ";
            cout << "simulate_text _ ";
            cout << "Exit" << endl;
        }
        else{
            cout << "Invalid command! Please try again." << endl;
        }
    }
    return 0;
}
