# YouGuan Bridge - injected into Data/Scripts.rvdata2 as its own segment
#
# Why files instead of HTTP:
#   RGSS3 embeds a trimmed Ruby 1.9 without a usable socket stack. Starting an
#   HTTP server from inside the game is not reliable, so the host and the game
#   exchange two small files instead:
#
#     .youguan/req.txt    host -> game   (written by the host, deleted by us)
#     .youguan/resp.txt   game -> host   (written by us, deleted by the host)
#
# The protocol is line based to keep the Ruby side free of a JSON parser:
#
#     id=12
#     method=GET
#     path=/actors
#     <body, everything after the third newline>
#
# Response:
#
#     id=12
#     ok=1
#     <JSON value>
#
# Polling is driven by SceneManager.update (once per frame), throttled to every
# EVERY frames. No threads: RGSS only schedules Ruby between Graphics.update
# calls, a background thread would starve during long scenes.
#
# Everything in this file is ASCII and Ruby 1.9 compatible. Game strings are
# UTF-8; they are written back as raw bytes.

module YouGuanBridge
  DIR = ".youguan"
  EVERY = 6

  @tick_count = 0
  @dir_ready = false
  @last_error = nil

  class << self
    def root
      # $0 is Game.exe (absolute or relative to the launch cwd). Prefer its
      # directory when it looks like a game root; fall back to the process cwd.
      begin
        dir = File.dirname(File.expand_path($0.to_s))
        return dir if File.exist?(File.join(dir, "Game.ini"))
      rescue Exception
      end
      Dir.pwd
    end

    def work_dir
      File.join(root, DIR)
    end

    def req_path
      File.join(work_dir, "req.txt")
    end

    def resp_path
      File.join(work_dir, "resp.txt")
    end

    def ensure_dir
      # 必须返回 true：调用方写的是 `return unless ensure_dir`，
      # 裸 `return` 返回 nil 会被当成失败，tick 永远走不到处理请求那一步。
      return true if @dir_ready
      d = work_dir
      unless File.directory?(d)
        begin
          Dir.mkdir(d)
        rescue Exception
        end
      end
      @dir_ready = File.directory?(d)
    end

    # Called from the SceneManager.update hook. Must never raise: an exception
    # here would kill the game loop.
    def tick
      @tick_count = (@tick_count || 0) + 1
      return unless ensure_dir
      return if (@tick_count % EVERY) != 0
      return unless File.exist?(req_path)

      raw = nil
      begin
        raw = File.open(req_path, "rb") { |f| f.read }
      rescue Exception
        return
      end
      return if raw.nil? || raw.empty?

      begin
        File.delete(req_path)
      rescue Exception
      end

      handle(raw)
    end

    def handle(raw)
      lines = raw.split("\n", 4)
      id = (lines[0] || "0").sub("id=", "").to_i
      method = (lines[1] || "GET").sub("method=", "")
      path = (lines[2] || "/").sub("path=", "")
      body = lines[3] || ""

      ok = true
      data = nil
      begin
        data = dispatch(path, method, body)
      rescue Exception => e
        ok = false
        data = e.message
      end
      write_resp(id, ok, data)
    end

    def write_resp(id, ok, data)
      text = "id=" + id.to_s + "\nok=" + (ok ? "1" : "0") + "\n"
      text << (ok ? json_value(data) : data.to_s)
      tmp = resp_path + ".tmp"
      begin
        File.open(tmp, "wb") { |f| f.write(text) }
        File.delete(resp_path) if File.exist?(resp_path)
        File.rename(tmp, resp_path)
      rescue Exception => e
        @last_error = e.message
        begin
          File.open(File.join(work_dir, "error.txt"), "wb") { |f| f.write(e.message) }
        rescue Exception
        end
      end
    end

    # ---------------------------------------------------------------- dispatch

    def dispatch(path, method, body)
      base = path
      query = ""
      if path.include?("?")
        parts = path.split("?", 2)
        base = parts[0]
        query = parts[1]
      end
      q = parse_query(query)

      case base
      when "/ping" then "pong"
      when "/alive" then true
      when "/system" then system_info
      when "/actors" then actors
      when "/actor" then patch_actor(q, body)
      when "/variables" then variables
      when "/variable" then set_variable(q)
      when "/switches" then switches
      when "/switch" then set_switch(q)
      when "/maps" then maps
      when "/player" then player
      when "/gold" then gold(method, q)
      when "/items" then party_items
      when "/data/items" then data_table($data_items)
      when "/data/weapons" then data_table($data_weapons)
      when "/data/armors" then data_table($data_armors)
      when "/data/skills" then data_table($data_skills)
      when "/actor/skills" then actor_skills(q)
      when "/actor/equips" then actor_equips(q)
      when "/actor/states" then actor_states(q)
      when "/events/common" then common_events
      else
        raise "YouGuan bridge: unsupported path " + base
      end
    end

    def parse_query(q)
      out = {}
      return out if q.nil? || q.empty?
      q.split("&").each do |pair|
        kv = pair.split("=", 2)
        next if kv.length < 2
        out[kv[0]] = kv[1]
      end
      out
    end

    # --------------------------------------------------------------- endpoints

    def system_info
      title = ""
      version_id = 0
      if defined?($data_system) && $data_system
        title = $data_system.game_title rescue ""
        version_id = $data_system.version_id rescue 0
      end
      {
        "gameTitle" => title.to_s,
        "version" => "VX Ace",
        "versionId" => version_id.to_i,
        "volumes" => { "bgm" => 0, "bgs" => 0, "me" => 0, "se" => 0 },
        "subtitlesEnabled" => false,
        "saveslotCount" => 0
      }
    end

    def actors
      out = []
      return out unless defined?($game_party) && $game_party
      members = $game_party.members rescue []
      members.each do |a|
        out << {
          "id" => actor_id(a),
          "name" => str(a.name),
          "nickname" => str(a.nickname),
          "className" => class_name(a),
          "level" => num(a.level),
          "hp" => num(a.hp),
          "mp" => num(a.mp),
          "tp" => 0,
          "mhp" => num(a.mhp),
          "mmp" => num(a.mmp),
          "params" => param_plus(a),
          "exp" => num(a.exp)
        }
      end
      out
    end

    def patch_actor(q, body)
      return "unsupported" unless defined?($game_actors) && $game_actors
      id = (q["id"] || "0").to_i
      a = $game_actors[id]
      raise "actor not found: " + id.to_s unless a
      # The host sends one "field=value" pair per line; flat on purpose.
      body.split("\n").each do |line|
        kv = line.split("=", 2)
        next if kv.length < 2
        key = kv[0]
        val = kv[1]
        case key
        when "name" then a.instance_variable_set(:@name, val)
        when "nickname" then a.instance_variable_set(:@nickname, val)
        when "level"
          begin
            a.change_level(val.to_i, false)
          rescue Exception
          end
        when "hp" then a.hp = val.to_i
        when "mp" then a.mp = val.to_i
        when "exp"
          begin
            a.change_exp(val.to_i, false)
          rescue Exception
          end
        end
      end
      "patched"
    end

    def variables
      names = []
      names = $data_system.variables if defined?($data_system) && $data_system
      out = []
      limit = names.length
      (1...limit).each do |i|
        out << { "id" => i, "name" => str(names[i]), "value" => var_value(i) }
      end
      out
    end

    def set_variable(q)
      return "unsupported" unless defined?($game_variables) && $game_variables
      id = (q["id"] || "0").to_i
      val = (q["value"] || "0").to_i
      $game_variables[id] = val
      "ok"
    end

    def switches
      names = []
      names = $data_system.switches if defined?($data_system) && $data_system
      out = []
      limit = names.length
      (1...limit).each do |i|
        out << { "id" => i, "name" => str(names[i]), "value" => sw_value(i) }
      end
      out
    end

    def set_switch(q)
      return "unsupported" unless defined?($game_switches) && $game_switches
      id = (q["id"] || "0").to_i
      $game_switches[id] = (q["value"] == "true")
      "ok"
    end

    def maps
      out = []
      return out unless defined?($data_mapinfos) && $data_mapinfos
      $data_mapinfos.each do |id, m|
        next if m.nil?
        name = m.name rescue ""
        next if name.nil?
        out << { "id" => id, "name" => str(name) }
      end
      out
    end

    def player
      return { "mapId" => -1, "x" => 0, "y" => 0, "direction" => 2, "through" => false } unless defined?($game_player) && $game_player
      {
        "mapId" => ($game_map ? ($game_map.map_id rescue -1) : -1),
        "x" => num($game_player.x),
        "y" => num($game_player.y),
        "direction" => num($game_player.direction),
        "through" => ($game_player.through rescue false)
      }
    end

    def gold(method, q)
      return "unsupported" unless defined?($game_party) && $game_party
      if method == "POST"
        # Game_Party exposes a reader only; write the ivar like RM's own
        # gain_gold would, without triggering the battle-result callbacks.
        $game_party.instance_variable_set(:@gold, (q["value"] || "0").to_i)
        return $game_party.gold
      end
      $game_party.gold
    end

    def party_items
      out = []
      return out unless defined?($game_party) && $game_party
      items = $game_party.items rescue []
      items.each do |it|
        next if it.nil?
        out << {
          "id" => data_id(it),
          "name" => str(it.name),
          "description" => str((it.description rescue "")),
          "count" => num(($game_party.item_number(it) rescue 0))
        }
      end
      out
    end

    def data_table(list)
      out = []
      return out unless list
      list.each do |it|
        next if it.nil?
        out << {
          "id" => data_id(it),
          "name" => str(it.name),
          "description" => str((it.description rescue ""))
        }
      end
      out
    end

    def actor_skills(q)
      return [] unless defined?($game_actors) && $game_actors
      a = $game_actors[(q["id"] || "0").to_i]
      return [] unless a
      out = []
      (a.skills rescue []).each do |sid|
        sk = ($data_skills ? $data_skills[sid] : nil)
        next if sk.nil?
        out << { "id" => sid, "name" => str(sk.name), "description" => str((sk.description rescue "")) }
      end
      out
    end

    def actor_equips(q)
      return [] unless defined?($game_actors) && $game_actors
      a = $game_actors[(q["id"] || "0").to_i]
      return [] unless a
      slots = [["weapon", 0], ["shield", 1], ["head", 2], ["body", 3], ["accessory", 4]]
      out = []
      slots.each do |pair|
        item = nil
        begin
          item = a.equips[pair[1]]
        rescue Exception
          item = nil
        end
        next if item.nil?
        out << {
          "slot" => pair[0],
          "itemId" => data_id(item),
          "name" => str(item.name),
          "kind" => item.class.name.to_s
        }
      end
      out
    end

    def actor_states(q)
      return [] unless defined?($game_actors) && $game_actors
      a = $game_actors[(q["id"] || "0").to_i]
      return [] unless a
      out = []
      (a.states rescue []).each do |st|
        next if st.nil?
        out << { "id" => data_id(st), "name" => str(st.name) }
      end
      out
    end

    def common_events
      out = []
      return out unless defined?($data_common_events) && $data_common_events
      $data_common_events.each do |ev|
        next if ev.nil?
        out << { "id" => data_id(ev), "name" => str(ev.name) }
      end
      out
    end

    # ------------------------------------------------------------------ values

    def actor_id(a)
      (a.id rescue 0).to_i
    end

    def class_name(a)
      cid = (a.class_id rescue 0)
      return "" unless defined?($data_classes) && $data_classes
      cls = $data_classes[cid]
      cls ? str(cls.name) : ""
    end

    def param_plus(_a)
      # VX Ace has no per-actor param bonus table like MV's _paramPlus.
      # Report zeros so the UI shows "no bonus" instead of inventing numbers.
      { "mhp" => 0, "mmp" => 0, "atk" => 0, "def" => 0,
        "mat" => 0, "mdf" => 0, "agi" => 0, "luk" => 0 }
    end

    def var_value(i)
      return 0 unless defined?($game_variables) && $game_variables
      ($game_variables[i] rescue 0).to_i
    end

    def sw_value(i)
      return false unless defined?($game_switches) && $game_switches
      ($game_switches[i] ? true : false)
    end

    def data_id(it)
      (it.id rescue 0).to_i
    end

    def num(v)
      return 0 if v.nil?
      v.to_i
    end

    def str(v)
      return "" if v.nil?
      v.to_s
    end

    # --------------------------------------------------------------- JSON emit

    def json_value(v)
      case v
      when nil then "null"
      when true then "true"
      when false then "false"
      when Integer then v.to_s
      when Float then v.to_s
      when String then json_string(v)
      when Symbol then json_string(v.to_s)
      when Array then "[" + v.map { |x| json_value(x) }.join(",") + "]"
      when Hash
        parts = []
        v.each { |k, val| parts << (json_string(k.to_s) + ":" + json_value(val)) }
        "{" + parts.join(",") + "}"
      else
        json_string(v.to_s)
      end
    end

    def json_string(s)
      out = '"'
      i = 0
      while i < s.length
        c = s[i]
        o = c.ord
        if c == '"'
          out << '\\"'
        elsif c == "\\"
          out << "\\\\"
        elsif o == 10
          out << "\\n"
        elsif o == 13
          out << "\\r"
        elsif o == 9
          out << "\\t"
        elsif o < 32
          out << sprintf("\\u%04x", o)
        else
          out << c
        end
        i += 1
      end
      out << '"'
    end
  end
end

# Hook Graphics.update instead of SceneManager.update.
#
# Measured on VX Ace: aliasing SceneManager.update inside `class << self` did
# not take effect (the game kept running, the bridge never ticked). Graphics.update
# is called by every scene, every frame, and is a plain module method, so the
# alias is reliable.
module Graphics
  class << self
    unless method_defined?(:youguan_graphics_update)
      alias_method :youguan_graphics_update, :update
      def update
        youguan_graphics_update
        begin
          YouGuanBridge.tick
        rescue Exception
          # never let the bridge break the game
        end
      end
    end
  end
end
