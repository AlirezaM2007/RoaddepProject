cmake_minimum_required(VERSION 3.10)
project(ReportSystemBackend CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)
include_directories(${CMAKE_SOURCE_DIR})

add_executable(user user.cpp)

add_executable(admin admin.cpp)

add_executable(server server_report.cpp)
target_link_libraries(server Threads::Threads)
