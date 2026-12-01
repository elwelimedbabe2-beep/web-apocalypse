# Used by start.command when Python is unavailable. Same behaviour as serve.py:
# it serves this computer only and stops once the game has been closed, which it
# knows because each launched window keeps a request to /__alive open.
require 'webrick'

# Seconds without a game window before the server stops.
FIRST_WINDOW_WAIT = 90 # time for the browser to open
CLOSED_WAIT = 6        # long enough to reload the page

def now
  Process.clock_gettime(Process::CLOCK_MONOTONIC)
end

lock = Mutex.new
windows = 0
# Kept apart: noticing a closed window must not cancel an expected one.
expected_until = now + FIRST_WINDOW_WAIT
reload_until = 0

server = WEBrick::HTTPServer.new(
  BindAddress: '127.0.0.1',
  Port: Integer(ARGV.fetch(0)),
  DocumentRoot: File.expand_path('..', __dir__),
  Logger: WEBrick::Log.new(File::NULL),
  AccessLog: []
)

server.mount_proc('/__expect') do |_request, response|
  lock.synchronize { expected_until = now + FIRST_WINDOW_WAIT }
  response.content_type = 'text/plain'
  response.body = 'web-apocalypse'
end

server.mount_proc('/__alive') do |_request, response|
  reader, writer = IO.pipe
  response.content_type = 'text/event-stream'
  response['Cache-Control'] = 'no-store'
  response.chunked = true
  response.body = reader
  lock.synchronize do
    windows += 1
    expected_until = 0
  end
  Thread.new do
    begin
      writer.write("retry: 1000\n\n")
      # WEBrick closes the pipe when it can no longer write to the browser.
      loop do
        sleep 1
        writer.write(":\n\n")
      end
    rescue IOError, SystemCallError
      # The window is gone.
    ensure
      writer.close unless writer.closed?
      lock.synchronize do
        windows -= 1
        reload_until = now + CLOSED_WAIT if windows.zero?
      end
    end
  end
end

# exit! does not wait for idle connections the browser may still hold.
%w[INT TERM HUP].each { |signal| trap(signal) { exit!(0) } }
Thread.new do
  sleep 0.5 until lock.synchronize { windows.zero? && now > [expected_until, reload_until].max }
  exit!(0)
end
server.start
